// @ts-check
/**
 * HitoFund · adaptador MOCK de la interfaz común.
 *
 * Simula MetaMask + los contratos sin red ni billetera reales. Todo lo que devuelve
 * es ficticio: `ResultadoTx.simulado` es true y los hashes de transacción tienen la
 * forma 'mock-tx-000001' (no son hashes reales). No hay direcciones de contratos.
 *
 * Las pantallas NO importan este archivo: usan `api` desde shared/api/index.js.
 *
 * @module shared/mocks/adaptador-mock
 */

import { RED_ESPERADA, TOKEN, CATEGORIAS, ESTADOS_PROYECTO } from '../api/contrato.js';
import { errorPropio } from '../api/errores.js';
import { normalizarDireccion, normalizarHash } from '../api/formato.js';
import { MotorHitoFund } from './motor-contrato.js';
import { crearEstadoInicial, VERSION_DATOS } from './datos-ejemplo.js';
import { almacenamientoLocal, serializar, deserializar } from './almacenamiento.js';

const MAX_UINT256 = 2n ** 256n - 1n;
const TIPOS_EVENTO = /** @type {const} */ (['cuenta', 'red', 'datos']);

// ---------------------------------------------------------------------------
// Validación de formato (lo que en la cadena rechazaría el ABI o la interfaz)
// ---------------------------------------------------------------------------

/** @param {unknown} valor @param {string} nombre */
function validarEntero(valor, nombre) {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 0) {
    throw errorPropio('FORMATO_INVALIDO', `${nombre} debe ser un number entero ≥ 0`);
  }
  return valor;
}

/** @param {unknown} valor @param {string} nombre */
function validarMonto(valor, nombre) {
  if (typeof valor !== 'bigint') {
    throw errorPropio('FORMATO_INVALIDO', `${nombre} debe ser bigint en unidades mínimas (usa aUnidades('1500'))`);
  }
  if (valor < 0n || valor > MAX_UINT256) throw errorPropio('FORMATO_INVALIDO', `${nombre} está fuera del rango de uint256`);
  return valor;
}

/** @param {unknown} valor @param {string} nombre */
function validarTexto(valor, nombre) {
  if (typeof valor !== 'string') throw errorPropio('FORMATO_INVALIDO', `${nombre} debe ser texto`);
  return valor;
}

/** @param {unknown} valor */
function validarCategoria(valor) {
  if (!CATEGORIAS.includes(/** @type {any} */ (valor))) {
    throw errorPropio('FORMATO_INVALIDO', `categoria debe ser una de: ${CATEGORIAS.join(', ')}`);
  }
  return /** @type {string} */ (valor);
}

/** @param {unknown} opciones */
function validarOpciones(opciones) {
  if (opciones !== undefined && (opciones === null || typeof opciones !== 'object')) {
    throw errorPropio('FORMATO_INVALIDO', 'las opciones de la transacción deben ser un objeto');
  }
  return /** @type {{alEnviar?: (hash: string) => void}} */ (opciones ?? {});
}

const esperar = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Crea el adaptador mock.
 * @param {object} [opciones]
 * @param {import('./almacenamiento.js').Almacenamiento} [opciones.almacenamiento] Por defecto, localStorage.
 * @param {number} [opciones.latenciaMs] Demora simulada de cada transacción (0 en pruebas).
 * @param {() => number} [opciones.ahoraReal] Hora real en segundos (se puede fijar en pruebas).
 * @returns {import('../api/interfaz.js').HitoFundApi}
 */
export function crearAdaptadorMock(opciones = {}) {
  const {
    almacenamiento = almacenamientoLocal(),
    latenciaMs = 400,
    ahoraReal = () => Math.floor(Date.now() / 1000),
  } = opciones;

  /** @type {Record<string, Set<Function>>} */
  const oyentes = { cuenta: new Set(), red: new Set(), datos: new Set() };
  let rechazarFirma = false;
  /** @type {Map<string, any>} */
  const estadosTxSimulados = new Map();
  /** @type {Promise<unknown>} */
  let cola = Promise.resolve();
  let motor = new MotorHitoFund(cargar(), { ahoraReal });

  // ---------------- Estado y persistencia ----------------

  /** Lee el estado guardado; si no existe, está dañado o es de otra versión, siembra los datos de ejemplo. */
  function cargar() {
    /** @type {any} */
    let estado = null;
    try {
      const texto = almacenamiento.leer();
      estado = texto ? deserializar(texto) : null;
    } catch {
      estado = null;
    }
    if (!estado || estado.version !== VERSION_DATOS) {
      estado = crearEstadoInicial(ahoraReal());
      almacenamiento.escribir(serializar(estado));
    }
    return estado;
  }

  function guardar() {
    almacenamiento.escribir(serializar(motor.e));
  }

  /** @param {'cuenta'|'red'|'datos'} tipo @param {unknown} [valor] */
  function notificar(tipo, valor) {
    for (const fn of oyentes[tipo]) {
      try {
        fn(valor);
      } catch (error) {
        console.error('[HitoFund mock] Error en un oyente de', tipo, error);
      }
    }
  }

  // Si otra pestaña cambia los datos (otra pantalla abierta), recargar y avisar.
  almacenamiento.alCambiarEnOtraPestana?.(() => {
    const antes = { cuenta: cuentaConectada(), red: motor.e.sim.chainId };
    motor = new MotorHitoFund(cargar(), { ahoraReal });
    if (antes.cuenta !== cuentaConectada()) notificar('cuenta', cuentaConectada());
    if (antes.red !== motor.e.sim.chainId) notificar('red', motor.e.sim.chainId);
    notificar('datos');
  });

  const sim = () => motor.e.sim;
  const copia = (/** @type {any} */ v) => structuredClone(v);

  function cuentaConectada() {
    return sim().conectada ? sim().cuentaActiva : null;
  }

  function exigirCuenta() {
    const cuenta = cuentaConectada();
    if (!cuenta) throw errorPropio('BILLETERA_NO_CONECTADA');
    return cuenta;
  }

  /** @param {string|undefined|null} direccion */
  function resolverDireccion(direccion) {
    return direccion === undefined || direccion === null ? exigirCuenta() : normalizarDireccion(direccion);
  }

  function exigirSepolia() {
    if (sim().chainId !== RED_ESPERADA.chainId) throw errorPropio('RED_INCORRECTA');
  }

  // ---------------- Transacciones ----------------

  /**
   * Envía una transacción simulada: cuenta conectada → red correcta → simulación del
   * contrato (si revierte, se lanza el error y nada cambia) → firma → confirmación.
   * Las transacciones se ejecutan de una en una, en orden.
   * @param {string} metodo
   * @param {any[]} args
   * @param {{alEnviar?: (hash: string) => void}} opcionesTx
   * @param {(resultado: any) => object} [extra]
   */
  function enviar(metodo, args, opcionesTx, extra) {
    const tarea = cola.then(async () => {
      const remitente = exigirCuenta();
      exigirSepolia();

      const respaldo = structuredClone(motor.e);
      const r = motor.transaccion(remitente, /** @type {any} */ (metodo), ...args);
      if (rechazarFirma) {
        rechazarFirma = false;
        motor.e = respaldo;
        throw errorPropio('FIRMA_RECHAZADA');
      }
      guardar();

      try {
        opcionesTx.alEnviar?.(r.hash);
      } catch (error) {
        console.error('[HitoFund mock] Error en alEnviar', error);
      }
      if (latenciaMs > 0) await esperar(latenciaMs);
      notificar('datos');

      return {
        hash: r.hash,
        simulado: true,
        bloque: r.bloque,
        timestamp: r.timestamp,
        eventos: r.eventos,
        enlaceExplorador: null,
        ...(extra ? extra(r.resultado) : {}),
      };
    });
    cola = tarea.catch(() => {});
    return tarea;
  }

  // ---------------- Conversión a los tipos de la interfaz ----------------

  /** @param {number} id */
  const proyecto = (id) => copia(motor.obtenerProyecto(id));

  /** @param {number} id */
  const hitos = (id) => motor.obtenerHitos(id).map((h, indice) => ({ indice, ...copia(h) }));

  function todosLosProyectos() {
    const lista = [];
    for (let id = 1; id <= motor.totalProyectos(); id++) lista.push(proyecto(id));
    return lista;
  }

  // =====================================================================
  // Interfaz
  // =====================================================================

  /** @type {import('../api/interfaz.js').HitoFundApi} */
  const api = {
    modo: 'mock',

    // ---------------- Billetera y red ----------------

    async conectar() {
      if (latenciaMs > 0) await esperar(Math.min(latenciaMs, 200));
      if (rechazarFirma) {
        rechazarFirma = false;
        throw errorPropio('FIRMA_RECHAZADA', 'conexión rechazada');
      }
      const estabaConectada = sim().conectada;
      sim().conectada = true;
      guardar();
      if (!estabaConectada) notificar('cuenta', sim().cuentaActiva);
      return sim().cuentaActiva;
    },

    async desconectar() {
      if (!sim().conectada) return;
      sim().conectada = false;
      guardar();
      notificar('cuenta', null);
    },

    async obtenerCuenta() {
      return cuentaConectada();
    },

    async obtenerRed() {
      const chainId = sim().chainId;
      const esCorrecta = chainId === RED_ESPERADA.chainId;
      return { chainId, nombre: esCorrecta ? RED_ESPERADA.nombre : `Red desconocida (${chainId})`, esCorrecta };
    },

    async cambiarRed() {
      if (sim().chainId === RED_ESPERADA.chainId) return;
      sim().chainId = RED_ESPERADA.chainId;
      guardar();
      notificar('red', RED_ESPERADA.chainId);
    },

    async obtenerTiempo() {
      exigirSepolia();
      return motor.ahora();
    },

    escuchar(tipo, fn) {
      if (!TIPOS_EVENTO.includes(/** @type {any} */ (tipo))) {
        throw errorPropio('FORMATO_INVALIDO', `tipo debe ser uno de: ${TIPOS_EVENTO.join(', ')}`);
      }
      if (typeof fn !== 'function') throw errorPropio('FORMATO_INVALIDO', 'fn debe ser una función');
      oyentes[tipo].add(fn);
      return () => { oyentes[tipo].delete(fn); };
    },

    // ---------------- Token htPEN ----------------

    async obtenerSaldoEth(direccion) {
      const cuenta = resolverDireccion(direccion);
      exigirSepolia();
      return motor.e.eth[cuenta] ?? 0n;
    },

    async obtenerSaldoToken(direccion) {
      return motor.balanceOf(resolverDireccion(direccion));
    },

    async obtenerAllowance(direccion) {
      return motor.allowance(resolverDireccion(direccion));
    },

    async autorizarTokens(monto, opcionesTx) {
      validarMonto(monto, 'monto');
      return enviar('approve', [monto], validarOpciones(opcionesTx));
    },

    async solicitarFaucet(opcionesTx) {
      return enviar('faucet', [], validarOpciones(opcionesTx));
    },

    async estadoFaucet(direccion) {
      const cuenta = resolverDireccion(direccion);
      return { puedeUsar: motor.puedeUsarFaucet(cuenta), proximo: motor.proximoFaucet(cuenta), cantidad: TOKEN.cantidadFaucet };
    },

    // ---------------- Lecturas de HitoFund ----------------

    async listarProyectos(filtro = {}) {
      if (filtro.estado !== undefined && !ESTADOS_PROYECTO.includes(/** @type {any} */ (filtro.estado))) {
        throw errorPropio('FORMATO_INVALIDO', `estado debe ser uno de: ${ESTADOS_PROYECTO.join(', ')}`);
      }
      if (filtro.categoria !== undefined) validarCategoria(filtro.categoria);
      return todosLosProyectos().filter((p) =>
        (filtro.estado === undefined || p.estado === filtro.estado)
        && (filtro.categoria === undefined || p.categoria === filtro.categoria));
    },

    async misProyectos(direccion) {
      const cuenta = resolverDireccion(direccion);
      const todos = todosLosProyectos();
      return {
        comoEjecutor: todos.filter((p) => p.ejecutor === cuenta),
        comoVerificador: todos.filter((p) => p.verificador === cuenta),
        comoAportante: todos.filter((p) => motor.aportes(p.id, cuenta) > 0n),
      };
    },

    async obtenerProyecto(id) {
      return proyecto(validarEntero(id, 'id'));
    },

    async obtenerHitos(id) {
      return hitos(validarEntero(id, 'id'));
    },

    async obtenerRol(id, direccion) {
      const p = motor.obtenerProyecto(validarEntero(id, 'id'));
      const cuenta = direccion === undefined || direccion === null ? cuentaConectada() : normalizarDireccion(direccion);
      if (!cuenta) return 'visitante';
      if (cuenta === p.ejecutor) return 'ejecutor';
      if (cuenta === p.verificador) return 'verificador';
      if (motor.aportes(id, cuenta) > 0n) return 'aportante';
      return 'visitante';
    },

    async obtenerAportes(id) {
      validarEntero(id, 'id');
      return motor.obtenerAportantes(id).map((direccion) => ({
        direccion,
        monto: motor.aportes(id, direccion),
        reembolsado: motor.reembolsado(id, direccion),
      }));
    },

    async reembolsoDisponible(id, direccion) {
      validarEntero(id, 'id');
      return motor.reembolsoDisponible(id, resolverDireccion(direccion));
    },

    async hayVencimiento(id) {
      return motor.hayVencimiento(validarEntero(id, 'id'));
    },

    async obtenerHistorial(filtro = {}) {
      if (filtro.idProyecto !== undefined) validarEntero(filtro.idProyecto, 'idProyecto');
      const cuenta = filtro.cuenta !== undefined ? normalizarDireccion(filtro.cuenta) : undefined;
      return copia(motor.e.eventos.filter((/** @type {any} */ ev) =>
        (filtro.idProyecto === undefined || ev.idProyecto === filtro.idProyecto)
        && (cuenta === undefined || Object.values(ev.datos).includes(cuenta))));
    },

    // ---------------- Escrituras de HitoFund ----------------

    async crearProyecto(datos, hitosNuevos, opcionesTx) {
      if (!datos || typeof datos !== 'object') throw errorPropio('FORMATO_INVALIDO', 'datos debe ser un objeto');
      if (!Array.isArray(hitosNuevos)) throw errorPropio('FORMATO_INVALIDO', 'hitos debe ser una lista');
      const d = {
        titulo: validarTexto(datos.titulo, 'titulo'),
        categoria: validarCategoria(datos.categoria),
        verificador: normalizarDireccion(datos.verificador),
        meta: validarMonto(datos.meta, 'meta'),
        fechaLimiteAceptacion: validarEntero(datos.fechaLimiteAceptacion, 'fechaLimiteAceptacion'),
        fechaLimiteFinanciacion: validarEntero(datos.fechaLimiteFinanciacion, 'fechaLimiteFinanciacion'),
        plazoRevision: validarEntero(datos.plazoRevision, 'plazoRevision'),
        metadatosURI: validarTexto(datos.metadatosURI, 'metadatosURI'),
        metadatosHash: normalizarHash(datos.metadatosHash),
      };
      const entregables = [];
      const montos = [];
      const fechas = [];
      hitosNuevos.forEach((h, i) => {
        if (!h || typeof h !== 'object') throw errorPropio('FORMATO_INVALIDO', `hitos[${i}] debe ser un objeto`);
        entregables.push(validarTexto(h.entregable, `hitos[${i}].entregable`));
        montos.push(validarMonto(h.monto, `hitos[${i}].monto`));
        fechas.push(validarEntero(h.fechaLimite, `hitos[${i}].fechaLimite`));
      });
      return /** @type {any} */ (enviar('crearProyecto', [d, entregables, montos, fechas], validarOpciones(opcionesTx),
        (id) => ({ id })));
    },

    async aceptarVerificador(id, opcionesTx) {
      return enviar('aceptarVerificador', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async rechazarEncargo(id, opcionesTx) {
      return enviar('rechazarEncargo', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async resolverAceptacionVencida(id, opcionesTx) {
      return enviar('resolverAceptacionVencida', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async resolverFinanciacionVencida(id, opcionesTx) {
      return enviar('resolverFinanciacionVencida', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async depositar(id, monto, opcionesTx) {
      validarEntero(id, 'id');
      validarMonto(monto, 'monto');
      return enviar('depositar', [id, monto], validarOpciones(opcionesTx));
    },

    async presentarEvidencia(id, indiceHito, enlace, hash, opcionesTx) {
      validarEntero(id, 'id');
      validarEntero(indiceHito, 'indiceHito');
      validarTexto(enlace, 'enlace');
      const hashNormalizado = normalizarHash(hash);
      return enviar('presentarEvidencia', [id, indiceHito, enlace, hashNormalizado], validarOpciones(opcionesTx));
    },

    async aprobarHito(id, opcionesTx) {
      return enviar('aprobarHito', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async rechazarHito(id, motivo, opcionesTx) {
      validarEntero(id, 'id');
      validarTexto(motivo, 'motivo');
      return enviar('rechazarHito', [id, motivo], validarOpciones(opcionesTx));
    },

    async cancelar(id, opcionesTx) {
      return enviar('cancelar', [validarEntero(id, 'id')], validarOpciones(opcionesTx));
    },

    async retirarReembolso(id, opcionesTx) {
      return /** @type {any} */ (enviar('retirarReembolso', [validarEntero(id, 'id')], validarOpciones(opcionesTx),
        (monto) => ({ monto })));
    },

    // ---------------- Solo simulación ----------------

    simulacion: {
      async listarCuentas() {
        return sim().cuentas.map((/** @type {any} */ c) => ({ ...c, activa: c.direccion === sim().cuentaActiva }));
      },

      async cambiarCuenta(direccion) {
        const cuenta = normalizarDireccion(direccion);
        if (!sim().cuentas.some((/** @type {any} */ c) => c.direccion === cuenta)) {
          throw errorPropio('FORMATO_INVALIDO', 'esa cuenta no existe en la simulación');
        }
        if (sim().cuentaActiva === cuenta) return;
        sim().cuentaActiva = cuenta;
        guardar();
        if (sim().conectada) notificar('cuenta', cuenta);
      },

      async adelantarTiempo(segundos) {
        validarEntero(segundos, 'segundos');
        motor.e.desfaseTiempo += segundos;
        guardar();
        notificar('datos');
        return motor.ahora();
      },

      async reiniciar() {
        await cola;
        rechazarFirma = false;
        almacenamiento.borrar();
        motor = new MotorHitoFund(cargar(), { ahoraReal });
        notificar('cuenta', cuentaConectada());
        notificar('red', sim().chainId);
        notificar('datos');
      },

      async simularRed(chainId) {
        validarEntero(chainId, 'chainId');
        if (sim().chainId === chainId) return;
        sim().chainId = chainId;
        guardar();
        notificar('red', chainId);
      },

      rechazarSiguienteFirma() {
        rechazarFirma = true;
      },

      /** Configura un estado simulado ('pendiente'|'confirmada'|'revertida'|'desconocida'|Error) para pruebas de AUD-3-02. */
      simularEstadoTransaccion(hashTx, estadoSimulado) {
        const clave = String(hashTx || '').trim().toLowerCase();
        if (!clave) return;
        if (estadoSimulado === null) {
          estadosTxSimulados.delete(clave);
        } else {
          estadosTxSimulados.set(clave, estadoSimulado);
        }
      },
    },

    /** Consulta de solo lectura del estado de una transacción en el mock. */
    async obtenerEstadoTransaccion(hashTx) {
      if (typeof hashTx !== 'string' || !hashTx.trim()) {
        throw errorPropio('FORMATO_INVALIDO', 'El hash de transacción es obligatorio.');
      }
      const hashLimpio = hashTx.trim().toLowerCase();
      const esHashValidoMock = /^mock-tx-\d+$/.test(hashLimpio) || /^0x[0-9a-f]{64}$/.test(hashLimpio);
      if (!esHashValidoMock) {
        throw errorPropio('FORMATO_INVALIDO', 'Formato de hash de transacción inválido.');
      }
      if (sim().chainId !== RED_ESPERADA.chainId) {
        throw errorPropio('RED_INCORRECTA');
      }
      if (estadosTxSimulados.has(hashLimpio)) {
        const simRes = estadosTxSimulados.get(hashLimpio);
        if (simRes instanceof Error) throw simRes;
        return { ...simRes, hash: hashLimpio };
      }
      const eventosTx = motor.e.eventos.filter((/** @type {any} */ ev) => String(ev.hashTx).toLowerCase() === hashLimpio);
      if (eventosTx.length > 0) {
        const evCreado = eventosTx.find((/** @type {any} */ ev) => ev.nombre === 'ProyectoCreado');
        const idProyecto = evCreado?.idProyecto ?? null;
        return {
          estado: idProyecto ? 'confirmada' : 'confirmada_sin_evento',
          status: 1,
          bloque: eventosTx[0].bloque,
          idProyecto,
          hash: hashLimpio,
        };
      }
      return { estado: 'desconocida', status: null, bloque: null, idProyecto: null, hash: hashLimpio };
    },
  };

  return api;
}

// @ts-check
/**
 * HitoFund · motor de simulación de HitoFund.sol y HitoFundToken.sol.
 *
 * Reproduce las reglas del contrato PROVISIONAL línea por línea: mismos estados,
 * permisos, validaciones y en el MISMO ORDEN (primero los modificadores
 * existe → soloX → enEstado, luego cada `require`), para que salga el mismo error
 * que saldría en la cadena. Si cambia el contrato oficial, este es el archivo
 * (junto con shared/api/contrato.js) que hay que actualizar.
 *
 * Es síncrono y no sabe nada de pantallas, billeteras ni localStorage:
 * eso lo pone adaptador-mock.js.
 *
 * @module shared/mocks/motor-contrato
 */

import { MAX_HITOS, TOKEN, HASH_CERO, DIRECCION_CERO, EVENTOS } from '../api/contrato.js';
import { errorContrato } from '../api/errores.js';

/** Clave interna con la que el motor guarda el saldo que custodia HitoFund. No es una dirección. */
export const CUSTODIA = 'custodia:HitoFund';

/** type(uint256).max: un allowance con este valor no se descuenta (como en OpenZeppelin). */
const MAX_UINT256 = 2n ** 256n - 1n;

/** Operaciones que pueden ejecutarse como transacción, por contrato. */
const OPERACIONES = Object.freeze({
  crearProyecto: 'HitoFund',
  aceptarVerificador: 'HitoFund',
  rechazarEncargo: 'HitoFund',
  resolverAceptacionVencida: 'HitoFund',
  depositar: 'HitoFund',
  resolverFinanciacionVencida: 'HitoFund',
  presentarEvidencia: 'HitoFund',
  aprobarHito: 'HitoFund',
  rechazarHito: 'HitoFund',
  cancelar: 'HitoFund',
  retirarReembolso: 'HitoFund',
  approve: 'HitoFundToken',
  faucet: 'HitoFundToken',
});

/**
 * Estado inicial vacío (antes de los datos de ejemplo).
 * Todos los montos son bigint; fechas, ids e índices son number; enums, su nombre.
 */
export function estadoVacio() {
  return {
    /** Segundos que se suman a la hora real para obtener la hora simulada. */
    desfaseTiempo: 0,
    bloque: 0,
    contadorTx: 0,
    /** @type {Record<string, bigint>} saldo de SepoliaETH simulado (no se descuenta gas). */
    eth: {},
    token: {
      /** @type {Record<string, bigint>} */
      saldos: {},
      /** @type {Record<string, bigint>} allowance(owner, HitoFund) */
      allowances: {},
      /** @type {Record<string, number>} */
      ultimoFaucet: {},
      totalSupply: 0n,
    },
    hitofund: {
      totalProyectos: 0,
      /** @type {Record<number, any>} */
      proyectos: {},
      /** @type {Record<number, any[]>} */
      hitos: {},
      /** @type {Record<number, string[]>} */
      aportantes: {},
      /** @type {Record<number, Record<string, bigint>>} */
      aportes: {},
      /** @type {Record<number, Record<string, boolean>>} */
      reembolsado: {},
      /** @type {Record<number, number>} */
      reembolsosHechos: {},
    },
    /** @type {any[]} */
    eventos: [],
  };
}

/**
 * @param {boolean} condicion
 * @param {import('../api/contrato.js').CodigoErrorContrato} codigo
 */
function exigir(condicion, codigo) {
  if (!condicion) throw errorContrato(codigo);
}

export class MotorHitoFund {
  /**
   * @param {ReturnType<typeof estadoVacio>} estado
   * @param {{ ahoraReal?: () => number }} [opciones] `ahoraReal` devuelve la hora real en segundos
   *   (se puede fijar en las pruebas).
   */
  constructor(estado, { ahoraReal = () => Math.floor(Date.now() / 1000) } = {}) {
    this.e = estado;
    this.ahoraReal = ahoraReal;
    /** @type {any[] | null} */
    this._eventosTx = null;
  }

  /** block.timestamp simulado. */
  ahora() {
    return this.ahoraReal() + this.e.desfaseTiempo;
  }

  // =====================================================================
  // Transacciones
  // =====================================================================

  /**
   * Ejecuta una operación como transacción atómica: si algo revierte, el estado no cambia.
   * @param {string} remitente msg.sender (en minúsculas)
   * @param {keyof typeof OPERACIONES} metodo
   * @param {...any} args
   */
  transaccion(remitente, metodo, ...args) {
    if (!(metodo in OPERACIONES)) throw new Error(`Operación desconocida: ${metodo}`);
    const respaldo = structuredClone(this.e);
    this._eventosTx = [];
    try {
      const resultado = /** @type {any} */ (this)[metodo](remitente, ...args);
      const bloque = ++this.e.bloque;
      const hash = `mock-tx-${String(++this.e.contadorTx).padStart(6, '0')}`;
      const timestamp = this.ahora();
      const eventos = this._eventosTx.map((ev) => ({ ...ev, bloque, timestamp, hashTx: hash }));
      this.e.eventos.push(...eventos);
      return { hash, bloque, timestamp, eventos: structuredClone(eventos), resultado };
    } catch (error) {
      this.e = respaldo;
      throw error;
    } finally {
      this._eventosTx = null;
    }
  }

  /**
   * @param {'HitoFund'|'HitoFundToken'} contrato
   * @param {string} nombre
   * @param {Record<string, any>} datos
   */
  _emitir(contrato, nombre, datos) {
    const parametros = /** @type {any} */ (EVENTOS)[contrato]?.[nombre];
    if (!parametros) throw new Error(`Evento desconocido: ${contrato}.${nombre}`);
    if (!this._eventosTx) throw new Error('Evento fuera de una transacción');
    this._eventosTx.push({
      contrato,
      nombre,
      idProyecto: contrato === 'HitoFund' ? datos.id : null,
      datos: structuredClone(datos),
    });
  }

  // =====================================================================
  // HitoFundToken (ERC-20 + faucet)
  // =====================================================================

  /** @param {string} cuenta */
  balanceOf(cuenta) {
    return this.e.token.saldos[cuenta] ?? 0n;
  }

  /** allowance(owner, HitoFund) @param {string} owner */
  allowance(owner) {
    return this.e.token.allowances[owner] ?? 0n;
  }

  /** @param {string} cuenta */
  puedeUsarFaucet(cuenta) {
    const ultimo = this.e.token.ultimoFaucet[cuenta] ?? 0;
    return ultimo === 0 || this.ahora() >= ultimo + TOKEN.esperaFaucet;
  }

  /** @param {string} cuenta */
  proximoFaucet(cuenta) {
    const ultimo = this.e.token.ultimoFaucet[cuenta] ?? 0;
    return ultimo === 0 ? 0 : ultimo + TOKEN.esperaFaucet;
  }

  /** approve(HitoFund, monto): fija el allowance (no lo suma). */
  approve(/** @type {string} */ remitente, /** @type {bigint} */ monto) {
    this.e.token.allowances[remitente] = monto;
    this._emitir('HitoFundToken', 'Approval', { owner: remitente, spender: 'HitoFund', value: monto });
    return true;
  }

  faucet(/** @type {string} */ remitente) {
    exigir(this.puedeUsarFaucet(remitente), 'FAUCET_EN_ESPERA');
    this.e.token.ultimoFaucet[remitente] = this.ahora();
    this._mint(remitente, TOKEN.cantidadFaucet);
    this._emitir('HitoFundToken', 'FaucetUsado', { cuenta: remitente, monto: TOKEN.cantidadFaucet });
  }

  /** Mint directo (equivale al mint del owner). Solo para los datos de ejemplo. */
  _mint(/** @type {string} */ destino, /** @type {bigint} */ monto) {
    this.e.token.saldos[destino] = this.balanceOf(destino) + monto;
    this.e.token.totalSupply += monto;
  }

  /** @param {string} desde @param {string} hacia @param {bigint} monto */
  _transferir(desde, hacia, monto) {
    const saldo = this.balanceOf(desde);
    if (saldo < monto) throw new Error('ERC20InsufficientBalance (no debería ocurrir: el contrato lo valida antes)');
    this.e.token.saldos[desde] = saldo - monto;
    this.e.token.saldos[hacia] = this.balanceOf(hacia) + monto;
  }

  /** safeTransferFrom(owner, HitoFund, monto) @param {string} owner @param {bigint} monto */
  _transferirDesde(owner, monto) {
    const permitido = this.allowance(owner);
    if (permitido < monto) throw new Error('ERC20InsufficientAllowance (no debería ocurrir: el contrato lo valida antes)');
    if (permitido !== MAX_UINT256) this.e.token.allowances[owner] = permitido - monto;
    this._transferir(owner, CUSTODIA, monto);
  }

  // =====================================================================
  // HitoFund · modificadores
  // =====================================================================

  /** @param {number} id */
  _existe(id) {
    exigir(id > 0 && id <= this.e.hitofund.totalProyectos, 'PROYECTO_INEXISTENTE');
    return this.e.hitofund.proyectos[id];
  }

  /** @param {any} p @param {string} remitente */
  _soloEjecutor(p, remitente) {
    exigir(remitente === p.ejecutor, 'SOLO_EJECUTOR');
  }

  /** @param {any} p @param {string} remitente */
  _soloVerificador(p, remitente) {
    exigir(remitente === p.verificador, 'SOLO_VERIFICADOR');
  }

  /** @param {any} p @param {string} estado */
  _enEstado(p, estado) {
    exigir(p.estado === estado, 'ESTADO_NO_PERMITIDO');
  }

  // =====================================================================
  // 1. Creación (ejecutor)
  // =====================================================================

  /**
   * @param {string} remitente
   * @param {any} datos DatosProyecto
   * @param {string[]} entregables
   * @param {bigint[]} montos
   * @param {number[]} fechasLimite
   */
  crearProyecto(remitente, datos, entregables, montos, fechasLimite) {
    const ahora = this.ahora();
    exigir(datos.titulo.length > 0, 'TITULO_VACIO');
    exigir(datos.verificador !== DIRECCION_CERO, 'VERIFICADOR_INVALIDO');
    exigir(datos.verificador !== remitente, 'VERIFICADOR_ES_EJECUTOR');
    exigir(datos.fechaLimiteAceptacion > ahora, 'ACEPTACION_NO_FUTURA');
    exigir(datos.fechaLimiteFinanciacion > datos.fechaLimiteAceptacion, 'FINANCIACION_ANTES_DE_ACEPTACION');
    exigir(datos.plazoRevision > 0, 'PLAZO_REVISION_INVALIDO');
    exigir(datos.metadatosURI.length > 0, 'METADATOS_URI_VACIO');
    exigir(datos.metadatosHash !== HASH_CERO, 'METADATOS_HASH_VACIO');

    const hf = this.e.hitofund;
    const id = ++hf.totalProyectos;
    this._guardarHitos(id, datos.meta, datos.fechaLimiteFinanciacion, entregables, montos, fechasLimite);

    hf.proyectos[id] = {
      id,
      ejecutor: remitente,
      verificador: datos.verificador,
      titulo: datos.titulo,
      categoria: datos.categoria,
      meta: datos.meta,
      recaudado: 0n,
      pagado: 0n,
      fechaLimiteAceptacion: datos.fechaLimiteAceptacion,
      fechaLimiteFinanciacion: datos.fechaLimiteFinanciacion,
      plazoRevision: datos.plazoRevision,
      metadatosURI: datos.metadatosURI,
      metadatosHash: datos.metadatosHash,
      estado: 'EsperandoVerificador',
      hitoActual: 0,
      cantidadHitos: montos.length,
      saldoReembolsable: 0n,
      totalReembolsado: 0n,
      creadoEn: ahora,
    };
    hf.aportantes[id] = [];
    hf.aportes[id] = {};
    hf.reembolsado[id] = {};
    hf.reembolsosHechos[id] = 0;

    this._emitir('HitoFund', 'ProyectoCreado', {
      id, ejecutor: remitente, verificador: datos.verificador, meta: datos.meta, categoria: datos.categoria,
    });
    return id;
  }

  /**
   * @param {number} id @param {bigint} meta @param {number} fechaLimiteFinanciacion
   * @param {string[]} entregables @param {bigint[]} montos @param {number[]} fechasLimite
   */
  _guardarHitos(id, meta, fechaLimiteFinanciacion, entregables, montos, fechasLimite) {
    const n = montos.length;
    exigir(n >= 1 && n <= MAX_HITOS, 'CANTIDAD_HITOS_INVALIDA');
    exigir(entregables.length === n && fechasLimite.length === n, 'LISTAS_HITOS_DISTINTAS');

    let suma = 0n;
    let fechaAnterior = fechaLimiteFinanciacion;
    const hitos = [];
    for (let i = 0; i < n; i++) {
      exigir(montos[i] > 0n, 'MONTO_HITO_NO_POSITIVO');
      exigir(entregables[i].length > 0, 'ENTREGABLE_VACIO');
      exigir(fechasLimite[i] > fechaAnterior, 'FECHAS_HITOS_DESORDENADAS');
      suma += montos[i];
      fechaAnterior = fechasLimite[i];
      hitos.push({
        entregable: entregables[i],
        monto: montos[i],
        fechaLimite: fechasLimite[i],
        estado: 'Pendiente',
        evidenciaURI: '',
        evidenciaHash: HASH_CERO,
        fechaEnvio: 0,
        motivoRechazo: '',
        intentos: 0,
      });
    }
    exigir(suma === meta, 'SUMA_HITOS_DISTINTA_META');
    this.e.hitofund.hitos[id] = hitos;
  }

  // =====================================================================
  // 2. Aceptación del encargo (verificador)
  // =====================================================================

  aceptarVerificador(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    this._soloVerificador(p, remitente);
    this._enEstado(p, 'EsperandoVerificador');
    exigir(this.ahora() <= p.fechaLimiteAceptacion, 'PLAZO_ACEPTACION_VENCIDO');
    p.estado = 'Financiando';
    this._emitir('HitoFund', 'EncargoAceptado', { id, verificador: remitente });
  }

  rechazarEncargo(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    this._soloVerificador(p, remitente);
    this._enEstado(p, 'EsperandoVerificador');
    p.estado = 'Anulado';
    this._emitir('HitoFund', 'EncargoRechazado', { id, verificador: remitente });
    this._emitir('HitoFund', 'ProyectoAnulado', { id, por: remitente });
  }

  resolverAceptacionVencida(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    this._enEstado(p, 'EsperandoVerificador');
    exigir(this.ahora() > p.fechaLimiteAceptacion, 'PLAZO_ACEPTACION_VIGENTE');
    p.estado = 'Anulado';
    this._emitir('HitoFund', 'ProyectoAnulado', { id, por: remitente });
  }

  // =====================================================================
  // 3. Financiación (aportantes)
  // =====================================================================

  depositar(/** @type {string} */ remitente, /** @type {number} */ id, /** @type {bigint} */ monto) {
    const p = this._existe(id);
    this._enEstado(p, 'Financiando');
    exigir(this.ahora() <= p.fechaLimiteFinanciacion, 'PLAZO_FINANCIACION_VENCIDO');
    exigir(remitente !== p.ejecutor && remitente !== p.verificador, 'EJECUTOR_O_VERIFICADOR_NO_APORTAN');
    exigir(monto > 0n, 'MONTO_NO_POSITIVO');
    exigir(p.recaudado + monto <= p.meta, 'APORTE_SUPERA_META');
    exigir(this.balanceOf(remitente) >= monto, 'SALDO_INSUFICIENTE');
    exigir(this.allowance(remitente) >= monto, 'ALLOWANCE_INSUFICIENTE');

    const hf = this.e.hitofund;
    if ((hf.aportes[id][remitente] ?? 0n) === 0n) {
      hf.aportantes[id].push(remitente);
    }
    hf.aportes[id][remitente] = (hf.aportes[id][remitente] ?? 0n) + monto;
    p.recaudado += monto;
    const completa = p.recaudado === p.meta;
    if (completa) p.estado = 'EnEjecucion';

    this._transferirDesde(remitente, monto);

    this._emitir('HitoFund', 'AporteRealizado', { id, aportante: remitente, monto, recaudado: p.recaudado });
    if (completa) this._emitir('HitoFund', 'FinanciacionCompletada', { id, recaudado: p.recaudado });
  }

  resolverFinanciacionVencida(/** @type {string} */ _remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    this._enEstado(p, 'Financiando');
    exigir(this.ahora() > p.fechaLimiteFinanciacion, 'FINANCIACION_VIGENTE');
    p.estado = 'Fallido';
    p.saldoReembolsable = p.recaudado;
    this._emitir('HitoFund', 'FinanciacionFallida', { id, recaudado: p.recaudado });
  }

  // =====================================================================
  // 4. Evidencias y revisión
  // =====================================================================

  presentarEvidencia(
    /** @type {string} */ remitente, /** @type {number} */ id, /** @type {number} */ indiceHito,
    /** @type {string} */ enlace, /** @type {string} */ hash,
  ) {
    const p = this._existe(id);
    this._soloEjecutor(p, remitente);
    this._enEstado(p, 'EnEjecucion');
    exigir(indiceHito === p.hitoActual, 'HITO_NO_ACTUAL');
    const h = this.e.hitofund.hitos[id][indiceHito];
    exigir(h.estado === 'Pendiente' || h.estado === 'Rechazado', 'HITO_YA_EN_REVISION_O_APROBADO');
    exigir(this.ahora() <= h.fechaLimite, 'PLAZO_HITO_VENCIDO');
    exigir(enlace.length > 0, 'EVIDENCIA_URI_VACIA');
    exigir(hash !== HASH_CERO, 'EVIDENCIA_HASH_VACIO');

    h.evidenciaURI = enlace;
    h.evidenciaHash = hash;
    h.fechaEnvio = this.ahora();
    h.intentos += 1;
    h.estado = 'EnRevision';

    this._emitir('HitoFund', 'EvidenciaPresentada', { id, indiceHito, enlace, hash, intento: h.intentos });
  }

  aprobarHito(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    this._soloVerificador(p, remitente);
    this._enEstado(p, 'EnEjecucion');
    const indice = p.hitoActual;
    const h = this.e.hitofund.hitos[id][indice];
    exigir(h.estado === 'EnRevision', 'HITO_NO_EN_REVISION');
    exigir(this.ahora() <= h.fechaEnvio + p.plazoRevision, 'PLAZO_REVISION_VENCIDO');

    h.estado = 'Aprobado';
    p.pagado += h.monto;
    p.hitoActual = indice + 1;
    const terminado = p.hitoActual === p.cantidadHitos;
    if (terminado) p.estado = 'Completado';

    this._transferir(CUSTODIA, p.ejecutor, h.monto);

    this._emitir('HitoFund', 'HitoAprobado', { id, indiceHito: indice, monto: h.monto, ejecutor: p.ejecutor });
    if (terminado) this._emitir('HitoFund', 'ProyectoCompletado', { id, pagado: p.pagado });
  }

  rechazarHito(/** @type {string} */ remitente, /** @type {number} */ id, /** @type {string} */ motivo) {
    const p = this._existe(id);
    this._soloVerificador(p, remitente);
    this._enEstado(p, 'EnEjecucion');
    exigir(motivo.length > 0, 'MOTIVO_OBLIGATORIO');
    const h = this.e.hitofund.hitos[id][p.hitoActual];
    exigir(h.estado === 'EnRevision', 'HITO_NO_EN_REVISION');
    exigir(this.ahora() <= h.fechaEnvio + p.plazoRevision, 'PLAZO_REVISION_VENCIDO');

    h.estado = 'Rechazado';
    h.motivoRechazo = motivo;

    this._emitir('HitoFund', 'HitoRechazado', { id, indiceHito: p.hitoActual, motivo });
  }

  // =====================================================================
  // 5. Cancelación y reembolsos
  // =====================================================================

  cancelar(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);

    if (p.estado === 'EsperandoVerificador') {
      exigir(remitente === p.ejecutor, 'SOLO_EJECUTOR');
      p.estado = 'Anulado';
      this._emitir('HitoFund', 'ProyectoAnulado', { id, por: remitente });
      return;
    }

    if (p.estado === 'Financiando') {
      exigir(remitente === p.ejecutor, 'SOLO_EJECUTOR_EN_FINANCIACION');
      if (p.recaudado === 0n) {
        p.estado = 'Anulado';
        this._emitir('HitoFund', 'ProyectoAnulado', { id, por: remitente });
        return;
      }
    } else if (p.estado === 'EnEjecucion') {
      const h = this.e.hitofund.hitos[id][p.hitoActual];
      const revisionVigente = h.estado === 'EnRevision' && this.ahora() <= h.fechaEnvio + p.plazoRevision;
      exigir(!revisionVigente, 'REVISION_VIGENTE');

      if (remitente !== p.ejecutor) {
        exigir(
          remitente === p.verificador || (this.e.hitofund.aportes[id][remitente] ?? 0n) > 0n,
          'SIN_PERMISO_CANCELAR',
        );
        exigir(this._hayVencimiento(p, h), 'SIN_CAUSAL_CANCELACION');
      }
    } else {
      exigir(false, 'NO_CANCELABLE');
    }

    p.estado = 'Cancelado';
    p.saldoReembolsable = p.recaudado - p.pagado;
    this._emitir('HitoFund', 'ProyectoCancelado', { id, por: remitente, saldoReembolsable: p.saldoReembolsable });
  }

  retirarReembolso(/** @type {string} */ remitente, /** @type {number} */ id) {
    const p = this._existe(id);
    const hf = this.e.hitofund;
    exigir(p.estado === 'Cancelado' || p.estado === 'Fallido', 'SIN_REEMBOLSOS');
    exigir((hf.aportes[id][remitente] ?? 0n) > 0n, 'NO_APORTASTE');
    exigir(!hf.reembolsado[id][remitente], 'YA_REEMBOLSADO');

    const monto = this._calcularReembolso(id, remitente);

    hf.reembolsado[id][remitente] = true;
    hf.reembolsosHechos[id] += 1;
    p.totalReembolsado += monto;

    if (monto > 0n) this._transferir(CUSTODIA, remitente, monto);
    this._emitir('HitoFund', 'ReembolsoRetirado', { id, aportante: remitente, monto });
    return monto;
  }

  // =====================================================================
  // 6. Lecturas
  // =====================================================================

  /** @param {number} id */
  obtenerProyecto(id) {
    return this._existe(id);
  }

  /** @param {number} id */
  obtenerHitos(id) {
    this._existe(id);
    return this.e.hitofund.hitos[id];
  }

  /** @param {number} id @param {number} indiceHito */
  obtenerHito(id, indiceHito) {
    this._existe(id);
    exigir(indiceHito < this.e.hitofund.hitos[id].length, 'HITO_INEXISTENTE');
    return this.e.hitofund.hitos[id][indiceHito];
  }

  /** @param {number} id */
  obtenerAportantes(id) {
    this._existe(id);
    return this.e.hitofund.aportantes[id];
  }

  /** mapping público aportes(id, cuenta) @param {number} id @param {string} cuenta */
  aportes(id, cuenta) {
    return this.e.hitofund.aportes[id]?.[cuenta] ?? 0n;
  }

  /** mapping público reembolsado(id, cuenta) @param {number} id @param {string} cuenta */
  reembolsado(id, cuenta) {
    return this.e.hitofund.reembolsado[id]?.[cuenta] ?? false;
  }

  /** @param {number} id @param {string} cuenta */
  reembolsoDisponible(id, cuenta) {
    const p = this._existe(id);
    if (p.estado !== 'Cancelado' && p.estado !== 'Fallido') return 0n;
    if (this.aportes(id, cuenta) === 0n || this.reembolsado(id, cuenta)) return 0n;
    return this._calcularReembolso(id, cuenta);
  }

  /** @param {number} id */
  hayVencimiento(id) {
    const p = this._existe(id);
    if (p.estado !== 'EnEjecucion') return false;
    return this._hayVencimiento(p, this.e.hitofund.hitos[id][p.hitoActual]);
  }

  totalProyectos() {
    return this.e.hitofund.totalProyectos;
  }

  // ---------------- Internas ----------------

  /** @param {any} p @param {any} h */
  _hayVencimiento(p, h) {
    if (h.estado === 'EnRevision') return this.ahora() > h.fechaEnvio + p.plazoRevision;
    return this.ahora() > h.fechaLimite;
  }

  /** @param {number} id @param {string} cuenta */
  _calcularReembolso(id, cuenta) {
    const p = this.e.hitofund.proyectos[id];
    const hf = this.e.hitofund;
    if (p.recaudado === 0n) return 0n;
    // Último aportante en retirar: recibe lo que queda (incluye el residuo del redondeo).
    if (hf.reembolsosHechos[id] + 1 === hf.aportantes[id].length) {
      return p.saldoReembolsable - p.totalReembolsado;
    }
    return (this.aportes(id, cuenta) * p.saldoReembolsable) / p.recaudado;
  }
}

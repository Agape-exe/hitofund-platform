// @ts-check
/**
 * Pruebas del adaptador mock y de la interfaz común (Módulo 02).
 * Cada prueba crea su propia simulación en memoria con el reloj fijo en T0.
 */

import { grupo, prueba, igual, verdadero, falla, ejecutar } from './mini-runner.js';
import {
  crearApi, aUnidades, formatearMonto, METODOS_API, verificarAdaptador, HitoFundError,
  ERRORES_CONTRATO, errorDesdeMotivo, TOKEN, HASH_CERO, CATEGORIAS, FORMATO_HASH,
} from '../../frontend/shared/api/index.js';
import { crearAdaptadorMock } from '../../frontend/shared/mocks/adaptador-mock.js';
import { crearAdaptadorBlockchain } from '../../frontend/shared/blockchain/adaptador-blockchain.js';
import { almacenamientoEnMemoria, serializar, deserializar } from '../../frontend/shared/mocks/almacenamiento.js';
import {
  CUENTAS as C, PROYECTOS as P, ARCHIVOS, enlaceArchivo, VERSION_DATOS, SALDO_INICIAL_FINANCIADOR,
} from '../../frontend/shared/mocks/datos-ejemplo.js';

/** @typedef {import('../../frontend/shared/api/interfaz.js').HitoFundApi} HitoFundApi */

const T0 = 1_800_000_000; // hora "real" fija de las pruebas (enero de 2027)
const D = 86400;
const H = 3600;
const u = (/** @type {number} */ n) => aUnidades(String(n)); // htPEN → unidades
const HASH_PRUEBA = '0x' + 'cd'.repeat(32);

/** @param {object} [opciones] @returns {HitoFundApi} */
function nuevoMock(opciones = {}) {
  return crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => T0, ...opciones });
}

/** Cambia a la cuenta y la conecta. @param {HitoFundApi} api @param {string} cuenta */
async function como(api, cuenta) {
  await /** @type {any} */ (api.simulacion).cambiarCuenta(cuenta);
  await api.conectar();
}

/** @param {HitoFundApi} api @param {number} segundos */
const adelantar = (api, segundos) => /** @type {any} */ (api.simulacion).adelantarTiempo(segundos);

/**
 * Crea un proyecto nuevo (Ejecutor 1 → Verificador 1 por defecto). Devuelve su id.
 * @param {HitoFundApi} api
 * @param {{ejecutor?: string, verificador?: string, montos?: bigint[], plazoRevision?: number,
 *   aceptacion?: number, financiacion?: number, fechas?: number[]}} [o]
 */
async function crearPrueba(api, o = {}) {
  const { ejecutor = C.ejecutor1, verificador = C.verificador1, montos = [u(600), u(400)],
    plazoRevision = 2 * D, aceptacion = 1 * D, financiacion = 3 * D } = o;
  await como(api, ejecutor);
  const ahora = await api.obtenerTiempo();
  const fechas = o.fechas ?? montos.map((_, i) => ahora + financiacion + (i + 1) * 5 * D);
  const r = await api.crearProyecto({
    titulo: 'Proyecto de prueba', categoria: 'Social', verificador, meta: montos.reduce((s, m) => s + m, 0n),
    fechaLimiteAceptacion: ahora + aceptacion, fechaLimiteFinanciacion: ahora + financiacion, plazoRevision,
    metadatosURI: 'mock://metadatos/prueba.json', metadatosHash: '0x' + 'ab'.repeat(32),
  }, montos.map((monto, i) => ({ entregable: `Entregable ${i + 1}`, monto, fechaLimite: fechas[i] })));
  return r.id;
}

/** approve + depositar. @param {HitoFundApi} api @param {string} cuenta @param {number} id @param {bigint} monto */
async function aportar(api, cuenta, id, monto) {
  await como(api, cuenta);
  await api.autorizarTokens(monto);
  return api.depositar(id, monto);
}

/** Crea, acepta y financia por completo un proyecto de prueba. */
async function proyectoEnEjecucion(/** @type {HitoFundApi} */ api, /** @type {any} */ o = {}) {
  const id = await crearPrueba(api, o);
  await como(api, o.verificador ?? C.verificador1);
  await api.aceptarVerificador(id);
  const p = await api.obtenerProyecto(id);
  await aportar(api, C.financiadorA, id, p.meta);
  return id;
}

/** SHA-256 de un archivo descargado (solo para verificar los datos de ejemplo; el cálculo real es del Est. 4). */
async function sha256Archivo(/** @type {string} */ url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`No se pudo descargar ${url}: ${r.status}`);
  const digest = await crypto.subtle.digest('SHA-256', await r.arrayBuffer());
  return '0x' + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// =====================================================================
grupo('Datos de ejemplo', () => {
  prueba('hay 6 proyectos con los estados pedidos y cubren las 4 categorías', async () => {
    const api = nuevoMock();
    const lista = await api.listarProyectos();
    igual(lista.map((p) => [p.id, p.estado]), [
      [P.sensoresIot, 'Financiando'], [P.robotVelocista, 'EnEjecucion'], [P.biblioteca, 'EsperandoVerificador'],
      [P.documental, 'Cancelado'], [P.tutorias, 'Completado'], [P.huerto, 'EnEjecucion'],
    ]);
    igual(new Set(lista.map((p) => p.categoria)).size, CATEGORIAS.length, 'categorías distintas');
  });

  prueba('a) Sensores IoT: meta 9,000, hitos 3,000/4,000/2,000 y 3,500 recaudados', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.sensoresIot);
    igual(p.meta, u(9000));
    igual((await api.obtenerHitos(P.sensoresIot)).map((h) => h.monto), [u(3000), u(4000), u(2000)]);
    igual(p.recaudado, u(3500));
  });

  prueba('b) Robot velocista: 2,400 con hitos 800/1,000/600, aportes 1,500 y 900, hito 1 en revisión', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.robotVelocista);
    igual(p.meta, u(2400));
    const hitos = await api.obtenerHitos(P.robotVelocista);
    igual(hitos.map((h) => h.monto), [u(800), u(1000), u(600)]);
    igual(hitos[0].estado, 'EnRevision');
    igual(hitos[0].indice, 0);
    igual(await api.obtenerAportes(P.robotVelocista), [
      { direccion: C.financiadorA, monto: u(1500), reembolsado: false },
      { direccion: C.financiadorB, monto: u(900), reembolsado: false },
    ]);
  });

  prueba('ningún proyecto activo nace vencido', async () => {
    const api = nuevoMock();
    const ahora = await api.obtenerTiempo();
    const sensores = await api.obtenerProyecto(P.sensoresIot);
    verdadero(sensores.fechaLimiteFinanciacion > ahora, 'financiación de Sensores vigente');
    const biblioteca = await api.obtenerProyecto(P.biblioteca);
    verdadero(biblioteca.fechaLimiteAceptacion > ahora, 'aceptación de Biblioteca vigente');
    const robot = await api.obtenerProyecto(P.robotVelocista);
    const hRobot = (await api.obtenerHitos(P.robotVelocista))[0];
    verdadero(hRobot.fechaEnvio + robot.plazoRevision > ahora, 'revisión del Robot vigente');
    igual(await api.hayVencimiento(P.robotVelocista), false);
    const hHuerto = (await api.obtenerHitos(P.huerto))[1];
    igual(hHuerto.estado, 'Rechazado');
    verdadero(hHuerto.fechaLimite > ahora, 'hito 2 del Huerto vigente');
    igual(await api.hayVencimiento(P.huerto), false);
  });

  prueba('Biblioteca espera la aceptación de Verificador 1', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.biblioteca);
    igual(p.verificador, C.verificador1);
    igual(await api.obtenerRol(P.biblioteca, C.verificador1), 'verificador');
  });

  prueba('Documental cancelado con reembolsos pendientes de 1,875 y 1,125', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.documental);
    igual([p.estado, p.pagado, p.saldoReembolsable, p.totalReembolsado], ['Cancelado', u(1000), u(3000), 0n]);
    igual(await api.reembolsoDisponible(P.documental, C.financiadorA), u(1875));
    igual(await api.reembolsoDisponible(P.documental, C.financiadorC), u(1125));
  });

  prueba('Tutorías completado con un rechazo y un reenvío en el hito 2', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.tutorias);
    igual([p.estado, p.pagado, p.hitoActual], ['Completado', u(1200), 2]);
    const h = (await api.obtenerHitos(P.tutorias))[1];
    igual([h.estado, h.intentos], ['Aprobado', 2]);
    verdadero(h.motivoRechazo.length > 0, 'guarda el último motivo de rechazo');
  });

  prueba('las fechas se calculan desde el reloj del momento del reinicio', async () => {
    const a = nuevoMock();
    const b = nuevoMock({ ahoraReal: () => T0 + 100 * D });
    const fa = (await a.obtenerHitos(P.robotVelocista))[0].fechaLimite;
    const fb = (await b.obtenerHitos(P.robotVelocista))[0].fechaLimite;
    igual(fb - fa, 100 * D);
    igual(fa, T0 + 3 * D);
  });

  prueba('los tokens cuadran: saldos + custodia = lo emitido', async () => {
    const api = nuevoMock();
    let total = 0n;
    for (const cuenta of Object.values(C)) total += await api.obtenerSaldoToken(cuenta);
    for (const p of await api.listarProyectos()) total += p.recaudado - p.pagado - p.totalReembolsado;
    igual(total, SALDO_INICIAL_FINANCIADOR * 3n);
  });

  prueba('misProyectos y obtenerRol derivan los roles', async () => {
    const api = nuevoMock();
    const v1 = await api.misProyectos(C.verificador1);
    igual(v1.comoVerificador.map((p) => p.id), [P.sensoresIot, P.robotVelocista, P.biblioteca]);
    const a = await api.misProyectos(C.financiadorA);
    igual(a.comoAportante.map((p) => p.id), [P.sensoresIot, P.robotVelocista, P.documental]);
    igual(await api.obtenerRol(P.huerto, C.ejecutor1), 'ejecutor');
    igual(await api.obtenerRol(P.huerto, C.financiadorB), 'aportante');
    igual(await api.obtenerRol(P.huerto, C.visitante), 'visitante');
    await falla(api.obtenerRol(99, C.visitante), 'PROYECTO_INEXISTENTE');
  });

  prueba('listarProyectos filtra por estado y categoría', async () => {
    const api = nuevoMock();
    igual((await api.listarProyectos({ estado: 'EnEjecucion' })).map((p) => p.id), [P.robotVelocista, P.huerto]);
    igual((await api.listarProyectos({ categoria: 'Universitario' })).map((p) => p.id), [P.robotVelocista, P.tutorias]);
    await falla(api.listarProyectos({ estado: /** @type {any} */ ('Activo') }), 'FORMATO_INVALIDO');
  });

  prueba('el historial es cronológico y se filtra por proyecto y por cuenta', async () => {
    const api = nuevoMock();
    const todos = await api.obtenerHistorial();
    // Varios eventos de una misma transacción comparten bloque: el orden es no decreciente.
    verdadero(todos.every((ev, i) => i === 0 || ev.bloque >= todos[i - 1].bloque), 'bloques en orden');
    verdadero(todos.every((ev, i) => i === 0 || ev.timestamp >= todos[i - 1].timestamp), 'tiempos en orden');
    const tutorias = await api.obtenerHistorial({ idProyecto: P.tutorias });
    igual(tutorias.map((e) => e.nombre), [
      'ProyectoCreado', 'EncargoAceptado', 'AporteRealizado', 'FinanciacionCompletada',
      'EvidenciaPresentada', 'HitoAprobado', 'EvidenciaPresentada', 'HitoRechazado',
      'EvidenciaPresentada', 'HitoAprobado', 'ProyectoCompletado',
    ]);
    const deC = await api.obtenerHistorial({ cuenta: C.financiadorC });
    verdadero(deC.length > 0 && deC.every((e) => Object.values(e.datos).includes(C.financiadorC)), 'solo eventos de C');
  });
});

// =====================================================================
grupo('Archivos de ejemplo y hashes SHA-256', () => {
  prueba('cada evidencia y cada JSON de metadatos se descarga y su SHA-256 coincide', async () => {
    const archivos = { ...ARCHIVOS.metadatos, ...ARCHIVOS.evidencias };
    for (const [nombre, archivo] of Object.entries(archivos)) {
      if (nombre === 'robotHito1Alterado') continue;
      igual(await sha256Archivo(enlaceArchivo(archivo)), archivo.hash, nombre);
    }
  });

  prueba('la copia alterada NO coincide con el hash registrado en el contrato', async () => {
    const api = nuevoMock();
    const h = (await api.obtenerHitos(P.robotVelocista))[0];
    igual(h.evidenciaHash, ARCHIVOS.evidencias.robotHito1.hash);
    igual(await sha256Archivo(h.evidenciaURI), h.evidenciaHash, 'el original coincide');
    const alterado = await sha256Archivo(enlaceArchivo(ARCHIVOS.evidencias.robotHito1Alterado));
    verdadero(alterado !== h.evidenciaHash, 'el alterado no coincide');
    igual(alterado, ARCHIVOS.evidencias.robotHito1Alterado.hash);
  });

  prueba('todos los hashes tienen formato bytes32 en minúsculas', async () => {
    const api = nuevoMock();
    for (const p of await api.listarProyectos()) {
      verdadero(/^0x[0-9a-f]{64}$/.test(p.metadatosHash), `metadatos de ${p.id}`);
      for (const h of await api.obtenerHitos(p.id)) verdadero(FORMATO_HASH.test(h.evidenciaHash), `hito ${h.indice} de ${p.id}`);
    }
  });
});

// =====================================================================
grupo('Billetera y red', () => {
  prueba('sin conectar: cuenta null, escrituras fallan y el rol es visitante', async () => {
    const api = nuevoMock();
    igual(await api.obtenerCuenta(), null);
    await falla(api.aceptarVerificador(P.biblioteca), 'BILLETERA_NO_CONECTADA');
    await falla(api.obtenerSaldoToken(), 'BILLETERA_NO_CONECTADA');
    igual(await api.obtenerRol(P.robotVelocista), 'visitante');
  });

  prueba('conectar, cambiar de cuenta y desconectar avisan a los oyentes', async () => {
    const api = nuevoMock();
    /** @type {unknown[]} */
    const avisos = [];
    const dejar = api.escuchar('cuenta', (c) => avisos.push(c));
    igual(await api.conectar(), C.financiadorA);
    await /** @type {any} */ (api.simulacion).cambiarCuenta(C.verificador1);
    igual(await api.obtenerCuenta(), C.verificador1);
    await api.desconectar();
    igual(await api.obtenerCuenta(), null);
    dejar();
    await api.conectar();
    igual(avisos, [C.financiadorA, C.verificador1, null]);
  });

  prueba('red incorrecta: las escrituras fallan hasta cambiar a Sepolia', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    await /** @type {any} */ (api.simulacion).simularRed(1);
    igual((await api.obtenerRed()).esCorrecta, false);
    await falla(api.aceptarVerificador(P.biblioteca), 'RED_INCORRECTA');
    await api.cambiarRed();
    igual(await api.obtenerRed(), { chainId: 11155111, nombre: 'Sepolia', esCorrecta: true });
    await api.aceptarVerificador(P.biblioteca);
  });

  prueba('red incorrecta: saldo de ETH y hora fallan hasta cambiar a Sepolia', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    await /** @type {any} */ (api.simulacion).simularRed(1);
    await falla(api.obtenerSaldoEth(), 'RED_INCORRECTA');
    await falla(api.obtenerSaldoEth(C.financiadorA), 'RED_INCORRECTA');
    await falla(api.obtenerTiempo(), 'RED_INCORRECTA');
    await api.cambiarRed();
    igual(await api.obtenerSaldoEth(), 5n * 10n ** 17n);
    igual(await api.obtenerTiempo(), T0);
  });

  prueba('firma rechazada: falla y no cambia nada', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    /** @type {any} */ (api.simulacion).rechazarSiguienteFirma();
    await falla(api.aceptarVerificador(P.biblioteca), 'FIRMA_RECHAZADA');
    igual((await api.obtenerProyecto(P.biblioteca)).estado, 'EsperandoVerificador');
    await api.aceptarVerificador(P.biblioteca);
    igual((await api.obtenerProyecto(P.biblioteca)).estado, 'Financiando');
  });

  prueba('ResultadoTx: simulado, sin explorador, hash ficticio y alEnviar antes de confirmar', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    let datos = 0;
    api.escuchar('datos', () => { datos++; });
    let enviado = '';
    const r = await api.aceptarVerificador(P.biblioteca, { alEnviar: (hash) => { enviado = hash; } });
    igual([r.simulado, r.enlaceExplorador], [true, null]);
    verdadero(/^mock-tx-\d{6}$/.test(r.hash), 'hash ficticio');
    igual(enviado, r.hash);
    igual(r.eventos.map((e) => e.nombre), ['EncargoAceptado']);
    igual(r.eventos[0].datos, { id: P.biblioteca, verificador: C.verificador1 });
    igual(datos, 1, 'aviso de datos');
  });
});

// =====================================================================
grupo('Token htPEN', () => {
  prueba('faucet: 5,000 htPEN una vez cada 24 h (exactamente a las 24 h ya se puede)', async () => {
    const api = nuevoMock();
    await como(api, C.visitante);
    igual(await api.obtenerSaldoToken(), 0n);
    const r = await api.solicitarFaucet();
    igual(r.eventos[0].nombre, 'FaucetUsado');
    igual(await api.obtenerSaldoToken(), TOKEN.cantidadFaucet);
    igual(await api.estadoFaucet(), { puedeUsar: false, proximo: T0 + D, cantidad: u(5000) });
    await falla(api.solicitarFaucet(), 'FAUCET_EN_ESPERA');
    await adelantar(api, D - 1);
    await falla(api.solicitarFaucet(), 'FAUCET_EN_ESPERA');
    await adelantar(api, 1);
    await api.solicitarFaucet();
    igual(await api.obtenerSaldoToken(), u(10000));
  });

  prueba('autorizarTokens fija el allowance (no lo suma) y depositar lo consume', async () => {
    const api = nuevoMock();
    await como(api, C.financiadorC);
    await api.autorizarTokens(u(100));
    await api.autorizarTokens(u(50));
    igual(await api.obtenerAllowance(), u(50));
    await api.depositar(P.sensoresIot, u(30));
    igual(await api.obtenerAllowance(), u(20));
  });

  prueba('el saldo de ETH simulado es 0.5 y no se descuenta gas', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    await api.aceptarVerificador(P.biblioteca);
    igual(await api.obtenerSaldoEth(), 5n * 10n ** 17n);
  });
});

// =====================================================================
grupo('Formato y validación de datos', () => {
  prueba('los montos deben ser bigint; ids e índices, number', async () => {
    const api = nuevoMock();
    await como(api, C.financiadorC);
    await falla(api.depositar(P.sensoresIot, /** @type {any} */ (100)), 'FORMATO_INVALIDO');
    await falla(api.autorizarTokens(/** @type {any} */ ('100')), 'FORMATO_INVALIDO');
    await falla(api.obtenerProyecto(/** @type {any} */ ('1')), 'FORMATO_INVALIDO');
    await falla(api.obtenerProyecto(1.5), 'FORMATO_INVALIDO');
  });

  prueba('el hash debe ser 0x + 64 hexadecimales; se guarda en minúsculas', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', '0x1234'), 'FORMATO_INVALIDO');
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', 'ab'.repeat(32)), 'FORMATO_INVALIDO', 'sin 0x');
    await api.presentarEvidencia(P.huerto, 1, 'mock://x', '0x' + 'AB'.repeat(32));
    igual((await api.obtenerHitos(P.huerto))[1].evidenciaHash, '0x' + 'ab'.repeat(32));
  });

  prueba('aUnidades y formatearMonto no usan punto flotante', async () => {
    igual(aUnidades('1500.5'), 1_500_500_000n);
    igual(aUnidades('0.000001'), 1n);
    igual(aUnidades(2400), 2_400_000_000n);
    igual(formatearMonto(1_500_500_000n), '1,500.50 htPEN');
    igual(formatearMonto(1n), '0.000001 htPEN');
    igual(formatearMonto(u(9000), { simbolo: false }), '9,000.00');
    await falla(() => aUnidades('1.1234567'), 'FORMATO_INVALIDO');
    await falla(() => aUnidades('1,500'), 'FORMATO_INVALIDO');
    await falla(() => aUnidades(1.5), 'FORMATO_INVALIDO');
  });
});

// =====================================================================
grupo('Flujo completo', () => {
  prueba('crear → aceptar → aportar → presentar → rechazar → reenviar → aprobar todo → Completado', async () => {
    const api = nuevoMock();
    const saldoInicial = await api.obtenerSaldoToken(C.ejecutor1);
    const id = await crearPrueba(api);
    igual(id, 7);
    igual((await api.obtenerProyecto(id)).estado, 'EsperandoVerificador');

    await como(api, C.verificador1);
    await api.aceptarVerificador(id);
    igual((await api.obtenerProyecto(id)).estado, 'Financiando');

    await aportar(api, C.financiadorA, id, u(700));
    const r = await aportar(api, C.financiadorB, id, u(300));
    igual(r.eventos.map((e) => e.nombre), ['AporteRealizado', 'FinanciacionCompletada']);
    igual((await api.obtenerProyecto(id)).estado, 'EnEjecucion');

    await como(api, C.ejecutor1);
    await api.presentarEvidencia(id, 0, 'mock://evidencia-1', HASH_PRUEBA);
    await como(api, C.verificador1);
    await api.rechazarHito(id, 'Falta el informe');
    let h = (await api.obtenerHitos(id))[0];
    igual([h.estado, h.motivoRechazo], ['Rechazado', 'Falta el informe']);

    await como(api, C.ejecutor1);
    await api.presentarEvidencia(id, 0, 'mock://evidencia-1b', HASH_PRUEBA);
    await como(api, C.verificador1);
    await api.aprobarHito(id);
    h = (await api.obtenerHitos(id))[0];
    igual([h.estado, h.intentos], ['Aprobado', 2]);

    await como(api, C.ejecutor1);
    await api.presentarEvidencia(id, 1, 'mock://evidencia-2', HASH_PRUEBA);
    await como(api, C.verificador1);
    const fin = await api.aprobarHito(id);
    igual(fin.eventos.map((e) => e.nombre), ['HitoAprobado', 'ProyectoCompletado']);

    const p = await api.obtenerProyecto(id);
    igual([p.estado, p.pagado, p.hitoActual], ['Completado', u(1000), 2]);
    igual(await api.obtenerSaldoToken(C.ejecutor1), saldoInicial + u(1000));
    await falla(api.cancelar(id), 'NO_CANCELABLE');
  });
});

// =====================================================================
grupo('Permisos', () => {
  prueba('solo el verificador designado acepta, rechaza el encargo, aprueba o rechaza hitos', async () => {
    const api = nuevoMock();
    await como(api, C.verificador2);
    await falla(api.aceptarVerificador(P.biblioteca), 'SOLO_VERIFICADOR');
    await falla(api.aprobarHito(P.robotVelocista), 'SOLO_VERIFICADOR');
    await como(api, C.ejecutor1);
    await falla(api.aprobarHito(P.robotVelocista), 'SOLO_VERIFICADOR', 'el ejecutor no aprueba');
    await falla(api.rechazarHito(P.robotVelocista, 'x'), 'SOLO_VERIFICADOR');
    await como(api, C.ejecutor2);
    await falla(api.rechazarEncargo(P.biblioteca), 'SOLO_VERIFICADOR');
  });

  prueba('el ejecutor y el verificador no pueden aportar', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    await falla(api.depositar(P.sensoresIot, u(10)), 'EJECUTOR_O_VERIFICADOR_NO_APORTAN');
    await como(api, C.verificador1);
    await falla(api.depositar(P.sensoresIot, u(10)), 'EJECUTOR_O_VERIFICADOR_NO_APORTAN');
  });

  prueba('solo el ejecutor presenta evidencia', async () => {
    const api = nuevoMock();
    await como(api, C.financiadorB);
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', HASH_PRUEBA), 'SOLO_EJECUTOR');
    await como(api, C.verificador2);
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', HASH_PRUEBA), 'SOLO_EJECUTOR');
  });

  prueba('cancelar: permisos por estado', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    await falla(api.cancelar(P.biblioteca), 'SOLO_EJECUTOR', 'EsperandoVerificador');
    await como(api, C.financiadorA);
    await falla(api.cancelar(P.sensoresIot), 'SOLO_EJECUTOR_EN_FINANCIACION');
    await como(api, C.financiadorB);
    await falla(api.cancelar(P.huerto), 'SIN_CAUSAL_CANCELACION', 'aportante sin vencimiento');
    await adelantar(api, 7 * D + 1);
    await como(api, C.visitante);
    await falla(api.cancelar(P.huerto), 'SIN_PERMISO_CANCELAR', 'visitante con vencimiento');
    await como(api, C.ejecutor1);
    await falla(api.cancelar(P.tutorias), 'NO_CANCELABLE');
  });

  prueba('reembolsos: solo aportantes, una vez y en estados con reembolso', async () => {
    const api = nuevoMock();
    await como(api, C.financiadorB);
    await falla(api.retirarReembolso(P.documental), 'NO_APORTASTE');
    await falla(api.retirarReembolso(P.robotVelocista), 'SIN_REEMBOLSOS');
    await como(api, C.financiadorA);
    const r = await api.retirarReembolso(P.documental);
    igual(r.monto, u(1875));
    await falla(api.retirarReembolso(P.documental), 'YA_REEMBOLSADO');
  });

  prueba('el orden de validación es el del contrato: existe → rol → estado → require', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    await falla(api.aprobarHito(99), 'PROYECTO_INEXISTENTE');
    await falla(api.aprobarHito(0), 'PROYECTO_INEXISTENTE');
    await falla(api.aprobarHito(P.biblioteca), 'SOLO_VERIFICADOR', 'rol antes que estado');
    await como(api, C.verificador1);
    await falla(api.aprobarHito(P.biblioteca), 'ESTADO_NO_PERMITIDO');
    await como(api, C.ejecutor1);
    await falla(api.depositar(P.biblioteca, u(1)), 'ESTADO_NO_PERMITIDO', 'depositar no tiene soloX');
  });
});

// =====================================================================
grupo('Validaciones del contrato', () => {
  prueba('crearProyecto valida cada dato y no deja rastros si revierte', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    const ahora = await api.obtenerTiempo();
    const base = {
      titulo: 'X', categoria: /** @type {const} */ ('Social'), verificador: C.verificador1, meta: u(100),
      fechaLimiteAceptacion: ahora + D, fechaLimiteFinanciacion: ahora + 2 * D, plazoRevision: D,
      metadatosURI: 'mock://m', metadatosHash: HASH_PRUEBA,
    };
    const hitos = [{ entregable: 'E', monto: u(100), fechaLimite: ahora + 3 * D }];
    const casos = /** @type {[object, object[], string][]} */ ([
      [{ titulo: '' }, hitos, 'TITULO_VACIO'],
      [{ verificador: '0x' + '0'.repeat(40) }, hitos, 'VERIFICADOR_INVALIDO'],
      [{ verificador: C.ejecutor1 }, hitos, 'VERIFICADOR_ES_EJECUTOR'],
      [{ fechaLimiteAceptacion: ahora }, hitos, 'ACEPTACION_NO_FUTURA'],
      [{ fechaLimiteFinanciacion: ahora + D }, hitos, 'FINANCIACION_ANTES_DE_ACEPTACION'],
      [{ plazoRevision: 0 }, hitos, 'PLAZO_REVISION_INVALIDO'],
      [{ metadatosURI: '' }, hitos, 'METADATOS_URI_VACIO'],
      [{ metadatosHash: HASH_CERO }, hitos, 'METADATOS_HASH_VACIO'],
      [{}, [], 'CANTIDAD_HITOS_INVALIDA'],
      [{ meta: u(1100) }, Array.from({ length: 11 }, (_, i) => ({ entregable: 'E', monto: u(100), fechaLimite: ahora + (3 + i) * D })), 'CANTIDAD_HITOS_INVALIDA'],
      [{}, [{ ...hitos[0], monto: 0n }], 'MONTO_HITO_NO_POSITIVO'],
      [{}, [{ ...hitos[0], entregable: '' }], 'ENTREGABLE_VACIO'],
      [{}, [{ ...hitos[0], fechaLimite: ahora + 2 * D }], 'FECHAS_HITOS_DESORDENADAS'],
      [{ meta: u(200) }, [hitos[0], { ...hitos[0], fechaLimite: ahora + 3 * D }], 'FECHAS_HITOS_DESORDENADAS'],
      [{ meta: u(99) }, hitos, 'SUMA_HITOS_DISTINTA_META'],
      [{ categoria: 'Deportivo' }, hitos, 'FORMATO_INVALIDO'],
    ]);
    for (const [cambio, h, codigo] of casos) {
      await falla(api.crearProyecto(/** @type {any} */ ({ ...base, ...cambio }), /** @type {any} */ (h)), codigo, codigo);
    }
    igual((await api.listarProyectos()).length, 6, 'ningún proyecto a medias');
    const ok = await api.crearProyecto(base, hitos);
    igual(ok.id, 7);
  });

  prueba('depositar: monto, meta, saldo y allowance', async () => {
    const api = nuevoMock();
    await como(api, C.visitante);
    await falla(api.depositar(P.sensoresIot, 0n), 'MONTO_NO_POSITIVO');
    await falla(api.depositar(P.sensoresIot, u(5501)), 'APORTE_SUPERA_META');
    await falla(api.depositar(P.sensoresIot, u(10)), 'SALDO_INSUFICIENTE');
    await api.solicitarFaucet();
    await falla(api.depositar(P.sensoresIot, u(10)), 'ALLOWANCE_INSUFICIENTE');
    await api.autorizarTokens(u(10));
    await api.depositar(P.sensoresIot, u(10));
    igual(await api.obtenerRol(P.sensoresIot), 'aportante');
  });

  prueba('evidencia y revisión: hito actual, estado del hito, enlace, hash y motivo', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    await falla(api.presentarEvidencia(P.huerto, 2, 'mock://x', HASH_PRUEBA), 'HITO_NO_ACTUAL');
    await falla(api.presentarEvidencia(P.robotVelocista, 0, 'mock://x', HASH_PRUEBA), 'HITO_YA_EN_REVISION_O_APROBADO');
    await falla(api.presentarEvidencia(P.huerto, 1, '', HASH_PRUEBA), 'EVIDENCIA_URI_VACIA');
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', HASH_CERO), 'EVIDENCIA_HASH_VACIO');
    await como(api, C.verificador2);
    await falla(api.aprobarHito(P.huerto), 'HITO_NO_EN_REVISION');
    await como(api, C.verificador1);
    await falla(api.rechazarHito(P.robotVelocista, ''), 'MOTIVO_OBLIGATORIO');
  });
});

// =====================================================================
grupo('Vencimientos', () => {
  prueba('aceptación: se puede aceptar justo en el límite, no un segundo después', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.biblioteca);
    const ahora = await api.obtenerTiempo();
    await adelantar(api, p.fechaLimiteAceptacion - ahora);
    await como(api, C.verificador1);
    await api.aceptarVerificador(P.biblioteca);
    igual((await api.obtenerProyecto(P.biblioteca)).estado, 'Financiando');

    const api2 = nuevoMock();
    await adelantar(api2, p.fechaLimiteAceptacion - ahora + 1);
    await como(api2, C.verificador1);
    await falla(api2.aceptarVerificador(P.biblioteca), 'PLAZO_ACEPTACION_VENCIDO');
  });

  prueba('aceptación vencida: cualquiera la resuelve y el proyecto queda Anulado', async () => {
    const api = nuevoMock();
    await como(api, C.visitante);
    await falla(api.resolverAceptacionVencida(P.biblioteca), 'PLAZO_ACEPTACION_VIGENTE');
    await adelantar(api, 5 * D + 1);
    const r = await api.resolverAceptacionVencida(P.biblioteca);
    igual(r.eventos[0].datos, { id: P.biblioteca, por: C.visitante });
    igual((await api.obtenerProyecto(P.biblioteca)).estado, 'Anulado');
    await falla(api.resolverAceptacionVencida(P.biblioteca), 'ESTADO_NO_PERMITIDO');
  });

  prueba('financiación vencida: sigue en Financiando hasta resolverla; luego Fallido con reembolso del 100%', async () => {
    const api = nuevoMock();
    await como(api, C.visitante);
    await falla(api.resolverFinanciacionVencida(P.sensoresIot), 'FINANCIACION_VIGENTE');
    await adelantar(api, 14 * D + 1);
    await como(api, C.financiadorC);
    await api.autorizarTokens(u(10));
    await falla(api.depositar(P.sensoresIot, u(10)), 'PLAZO_FINANCIACION_VENCIDO');
    igual((await api.obtenerProyecto(P.sensoresIot)).estado, 'Financiando', 'no cambia solo');
    await api.resolverFinanciacionVencida(P.sensoresIot);
    const p = await api.obtenerProyecto(P.sensoresIot);
    igual([p.estado, p.saldoReembolsable], ['Fallido', u(3500)]);
    await como(api, C.financiadorA);
    igual((await api.retirarReembolso(P.sensoresIot)).monto, u(2000));
    await como(api, C.financiadorB);
    igual((await api.retirarReembolso(P.sensoresIot)).monto, u(1500));
  });

  prueba('hito vencido: el ejecutor ya no presenta; un aportante cancela y se reembolsa lo no pagado', async () => {
    const api = nuevoMock();
    await adelantar(api, 7 * D + 1);
    igual(await api.hayVencimiento(P.huerto), true);
    await como(api, C.ejecutor1);
    await falla(api.presentarEvidencia(P.huerto, 1, 'mock://x', HASH_PRUEBA), 'PLAZO_HITO_VENCIDO');
    await como(api, C.financiadorC);
    await api.cancelar(P.huerto);
    const p = await api.obtenerProyecto(P.huerto);
    igual([p.estado, p.saldoReembolsable], ['Cancelado', u(3000)]);
    await como(api, C.financiadorB);
    igual((await api.retirarReembolso(P.huerto)).monto, u(1800));
    await como(api, C.financiadorC);
    igual((await api.retirarReembolso(P.huerto)).monto, u(1200));
  });

  prueba('revisión vigente: nadie puede cancelar (ni el ejecutor)', async () => {
    const api = nuevoMock();
    await como(api, C.ejecutor1);
    await falla(api.cancelar(P.robotVelocista), 'REVISION_VIGENTE');
    await como(api, C.financiadorA);
    await falla(api.cancelar(P.robotVelocista), 'REVISION_VIGENTE');
  });

  prueba('revisión vencida: el verificador ya no aprueba ni rechaza (sí justo en el límite)', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.robotVelocista);
    const h = (await api.obtenerHitos(P.robotVelocista))[0];
    const limite = h.fechaEnvio + p.plazoRevision;

    const enLimite = nuevoMock();
    await adelantar(enLimite, limite - T0);
    await como(enLimite, C.verificador1);
    await enLimite.rechazarHito(P.robotVelocista, 'Último segundo');

    await adelantar(api, limite - T0 + 1);
    await como(api, C.verificador1);
    await falla(api.aprobarHito(P.robotVelocista), 'PLAZO_REVISION_VENCIDO');
    await falla(api.rechazarHito(P.robotVelocista, 'Tarde'), 'PLAZO_REVISION_VENCIDO');
    await como(api, C.ejecutor1);
    await falla(api.presentarEvidencia(P.robotVelocista, 0, 'mock://x', HASH_PRUEBA), 'HITO_YA_EN_REVISION_O_APROBADO',
      'el ejecutor tampoco puede reenviar');
    igual(await api.hayVencimiento(P.robotVelocista), true);
    await como(api, C.verificador1);
    await api.cancelar(P.robotVelocista);
    igual((await api.obtenerProyecto(P.robotVelocista)).saldoReembolsable, u(2400));
  });

  prueba('decisión pendiente: si la revisión termina después del plazo del siguiente hito, este nace vencido', async () => {
    const api = nuevoMock();
    const ahora = await api.obtenerTiempo();
    // financiación vence en T0+3d; hito 1 en T0+5d; hito 2 en T0+6d; revisión de 5 días
    const id = await proyectoEnEjecucion(api, { fechas: [ahora + 5 * D, ahora + 6 * D], plazoRevision: 5 * D });
    await adelantar(api, 5 * D);
    await como(api, C.ejecutor1);
    await api.presentarEvidencia(id, 0, 'mock://e1', HASH_PRUEBA);
    await adelantar(api, 2 * D); // T0+7d: revisión vigente, pero el hito 2 venció en T0+6d
    await como(api, C.verificador1);
    await api.aprobarHito(id);
    igual(await api.hayVencimiento(id), true, 'el hito 2 nace vencido');
    await como(api, C.ejecutor1);
    await falla(api.presentarEvidencia(id, 1, 'mock://e2', HASH_PRUEBA), 'PLAZO_HITO_VENCIDO');
  });

  prueba('cancelar antes de la ejecución: Anulado sin fondos, Cancelado con el 100% si hubo aportes', async () => {
    const api = nuevoMock();
    const a = await crearPrueba(api);
    await api.cancelar(a);
    igual((await api.obtenerProyecto(a)).estado, 'Anulado');

    const b = await crearPrueba(api);
    await como(api, C.verificador1);
    await api.aceptarVerificador(b);
    await como(api, C.ejecutor1);
    const r = await api.cancelar(b);
    igual(r.eventos.map((e) => e.nombre), ['ProyectoAnulado']);

    const c = await crearPrueba(api);
    await como(api, C.verificador1);
    await api.aceptarVerificador(c);
    await aportar(api, C.financiadorA, c, u(250));
    await como(api, C.ejecutor1);
    await api.cancelar(c);
    const p = await api.obtenerProyecto(c);
    igual([p.estado, p.saldoReembolsable], ['Cancelado', u(250)]);
  });

  prueba('rechazar el encargo deja el proyecto Anulado', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    const r = await api.rechazarEncargo(P.biblioteca);
    igual(r.eventos.map((e) => e.nombre), ['EncargoRechazado', 'ProyectoAnulado']);
    igual((await api.obtenerProyecto(P.biblioteca)).estado, 'Anulado');
  });
});

// =====================================================================
grupo('Reembolso proporcional', () => {
  prueba('Robot velocista: tras pagar el hito 1 y cancelar, los reembolsos son 1,000 y 600', async () => {
    const api = nuevoMock();
    const saldoA = await api.obtenerSaldoToken(C.financiadorA);
    const saldoB = await api.obtenerSaldoToken(C.financiadorB);
    await como(api, C.verificador1);
    await api.aprobarHito(P.robotVelocista);
    await como(api, C.ejecutor1);
    await api.cancelar(P.robotVelocista);
    igual((await api.obtenerProyecto(P.robotVelocista)).saldoReembolsable, u(1600));
    igual(await api.reembolsoDisponible(P.robotVelocista, C.financiadorA), u(1000));
    igual(await api.reembolsoDisponible(P.robotVelocista, C.financiadorB), u(600));

    await como(api, C.financiadorA);
    igual((await api.retirarReembolso(P.robotVelocista)).monto, u(1000));
    await como(api, C.financiadorB);
    igual((await api.retirarReembolso(P.robotVelocista)).monto, u(600));
    igual(await api.obtenerSaldoToken(C.financiadorA), saldoA + u(1000));
    igual(await api.obtenerSaldoToken(C.financiadorB), saldoB + u(600));
    const p = await api.obtenerProyecto(P.robotVelocista);
    igual(p.totalReembolsado, p.saldoReembolsable);
    igual(await api.obtenerAportes(P.robotVelocista), [
      { direccion: C.financiadorA, monto: u(1500), reembolsado: true },
      { direccion: C.financiadorB, monto: u(900), reembolsado: true },
    ]);
  });

  prueba('Robot velocista en orden inverso: también 600 y 1,000', async () => {
    const api = nuevoMock();
    await como(api, C.verificador1);
    await api.aprobarHito(P.robotVelocista);
    await como(api, C.ejecutor1);
    await api.cancelar(P.robotVelocista);
    await como(api, C.financiadorB);
    igual((await api.retirarReembolso(P.robotVelocista)).monto, u(600));
    await como(api, C.financiadorA);
    igual((await api.retirarReembolso(P.robotVelocista)).monto, u(1000));
  });

  prueba('con residuo de redondeo, el último en retirar recibe el resto (22 + 22 + 23 = 67 unidades)', async () => {
    const api = nuevoMock();
    const id = await crearPrueba(api, { montos: [33n, 67n] });
    await como(api, C.verificador1);
    await api.aceptarVerificador(id);
    await aportar(api, C.financiadorA, id, 33n);
    await aportar(api, C.financiadorB, id, 33n);
    await aportar(api, C.financiadorC, id, 34n);
    await como(api, C.ejecutor1);
    await api.presentarEvidencia(id, 0, 'mock://e', HASH_PRUEBA);
    await como(api, C.verificador1);
    await api.aprobarHito(id);
    await como(api, C.ejecutor1);
    await api.cancelar(id);
    igual((await api.obtenerProyecto(id)).saldoReembolsable, 67n);

    igual(await api.reembolsoDisponible(id, C.financiadorC), 22n, 'C antes de que otros retiren');
    await como(api, C.financiadorA);
    igual((await api.retirarReembolso(id)).monto, 22n);
    await como(api, C.financiadorB);
    igual((await api.retirarReembolso(id)).monto, 22n);
    igual(await api.reembolsoDisponible(id, C.financiadorC), 23n, 'C ahora es el último');
    await como(api, C.financiadorC);
    igual((await api.retirarReembolso(id)).monto, 23n);
    const p = await api.obtenerProyecto(id);
    igual(p.totalReembolsado, 67n);
    igual(await api.reembolsoDisponible(id, C.financiadorC), 0n, 'ya retiró');
  });
});

// =====================================================================
grupo('Persistencia y reinicio', () => {
  prueba('los datos sobreviven entre instancias que comparten el almacenamiento', async () => {
    const almacen = almacenamientoEnMemoria();
    const a = nuevoMock({ almacenamiento: almacen });
    await como(a, C.verificador1);
    await a.aceptarVerificador(P.biblioteca);
    const b = nuevoMock({ almacenamiento: almacen });
    igual((await b.obtenerProyecto(P.biblioteca)).estado, 'Financiando');
    igual(await b.obtenerCuenta(), C.verificador1);
  });

  prueba('si cambia la versión guardada, los datos se reinician solos', async () => {
    const almacen = almacenamientoEnMemoria();
    const a = nuevoMock({ almacenamiento: almacen });
    await como(a, C.verificador1);
    await a.aceptarVerificador(P.biblioteca);
    const guardado = deserializar(/** @type {string} */ (almacen.leer()));
    igual(guardado.version, VERSION_DATOS);
    guardado.version = VERSION_DATOS + 1;
    almacen.escribir(serializar(guardado));
    const b = nuevoMock({ almacenamiento: almacen });
    igual((await b.obtenerProyecto(P.biblioteca)).estado, 'EsperandoVerificador');
    igual(deserializar(/** @type {string} */ (almacen.leer())).version, VERSION_DATOS);
  });

  prueba('si los datos guardados están dañados, se reinician', async () => {
    const b = nuevoMock({ almacenamiento: almacenamientoEnMemoria('{esto no es JSON') });
    igual((await b.listarProyectos()).length, 6);
  });

  prueba('reiniciar() vuelve a los datos de ejemplo, al reloj real y desconecta', async () => {
    const api = nuevoMock();
    await crearPrueba(api);
    await adelantar(api, 30 * D);
    await api.simulacion?.reiniciar();
    igual((await api.listarProyectos()).length, 6);
    igual(await api.obtenerTiempo(), T0);
    igual(await api.obtenerCuenta(), null);
  });

  prueba('serializar/deserializar conserva los bigint', async () => {
    const valor = { a: 2n ** 200n, b: [1n, 2], c: { $bigint: 'no', d: 1 } };
    igual(deserializar(serializar(valor)), valor);
  });
});

// =====================================================================
grupo('Modo, interfaz y errores', () => {
  prueba('el mock y el adaptador blockchain implementan toda la interfaz', async () => {
    verificarAdaptador(nuevoMock());
    verificarAdaptador(crearApi('blockchain'));
    igual(Object.keys(METODOS_API).length, 33);
  });

  prueba('modo blockchain: error claro por falta de dirección desplegada', async () => {
    const api = verificarAdaptador(crearAdaptadorBlockchain({
      contratos: { hitoFund: '', token: '', bloqueDespliegue: 0, rpcLectura: '' },
      obtenerProveedor: () => null,
      almacenamiento: almacenamientoEnMemoria(),
    }));
    igual([api.modo, api.simulacion], ['blockchain', null]);
    const error = await falla(api.obtenerProyecto(1), 'NO_IMPLEMENTADO');
    verdadero(error instanceof HitoFundError, 'es HitoFundError');
    igual(error.origen, 'adaptador');
    igual(error.detalle, 'Falta la dirección desplegada de hitoFund en Sepolia (frontend/config/contratos.js).');
    await falla(api.listarProyectos(), 'NO_IMPLEMENTADO');
    await falla(api.depositar(1, 1n), 'NO_IMPLEMENTADO');
  });

  prueba('un modo desconocido falla al crear la interfaz', async () => {
    let error = null;
    try { crearApi(/** @type {any} */ ('otro')); } catch (e) { error = e; }
    verdadero(error !== null && String(error).includes('Modo desconocido'), 'lanza error');
  });

  prueba('los errores del contrato traen código, mensaje y el texto exacto del require', async () => {
    const api = nuevoMock();
    await como(api, C.verificador2);
    const error = await falla(api.aceptarVerificador(P.biblioteca), 'SOLO_VERIFICADOR');
    igual([error.origen, error.motivoContrato], ['contrato', 'Solo el verificador designado']);
    verdadero(error.mensaje.length > 0, 'mensaje amigable');
  });

  prueba('errorDesdeMotivo traduce cada require y los textos no se repiten', async () => {
    const motivos = Object.values(ERRORES_CONTRATO).map((e) => e.motivo);
    igual(new Set(motivos).size, motivos.length, 'motivos únicos');
    for (const [codigo, def] of Object.entries(ERRORES_CONTRATO)) igual(errorDesdeMotivo(def.motivo).codigo, codigo);
    igual(errorDesdeMotivo('algo raro').codigo, 'DESCONOCIDO');
  });

  prueba('las lecturas devuelven copias: modificarlas no cambia la simulación', async () => {
    const api = nuevoMock();
    const p = await api.obtenerProyecto(P.sensoresIot);
    p.recaudado = 0n;
    igual((await api.obtenerProyecto(P.sensoresIot)).recaudado, u(3500));
  });
});

ejecutar();

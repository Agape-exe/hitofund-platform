// @ts-check
/**
 * HitoFund · datos de ejemplo del modo simulación.
 *
 * Todo es FICTICIO: cuentas, proyectos, archivos y "transacciones".
 * Los proyectos se crean ejecutando las mismas operaciones del contrato (motor-contrato.js)
 * con fechas RELATIVAS a la hora simulada del reinicio, así que nunca nacen vencidos
 * y su historial de eventos es coherente.
 *
 * Si cambias algo aquí, sube VERSION_DATOS: los navegadores que tengan la versión
 * anterior en localStorage se reinician solos.
 *
 * @module shared/mocks/datos-ejemplo
 */

import { RED_ESPERADA, UNIDAD_TOKEN } from '../api/contrato.js';
import { estadoVacio, MotorHitoFund } from './motor-contrato.js';

/** Versión de los datos guardados en localStorage. */
export const VERSION_DATOS = 1;

const D = 86400;
const H = 3600;

/** Convierte htPEN enteros a unidades mínimas. */
const htPEN = (/** @type {number} */ n) => BigInt(n) * UNIDAD_TOKEN;

/**
 * Cuentas simuladas. Las direcciones son visiblemente ficticias (casi todo ceros).
 * a00x = ejecutores, b00x = verificadores, c00x = financiadores, d001 = visitante.
 */
export const CUENTAS = Object.freeze({
  ejecutor1: '0x000000000000000000000000000000000000a001',
  ejecutor2: '0x000000000000000000000000000000000000a002',
  verificador1: '0x000000000000000000000000000000000000b001',
  verificador2: '0x000000000000000000000000000000000000b002',
  financiadorA: '0x000000000000000000000000000000000000c001',
  financiadorB: '0x000000000000000000000000000000000000c002',
  financiadorC: '0x000000000000000000000000000000000000c003',
  visitante: '0x000000000000000000000000000000000000d001',
});

/** Nombre visible de cada cuenta simulada. */
export const NOMBRES_CUENTAS = Object.freeze({
  [CUENTAS.ejecutor1]: 'Ejecutor 1',
  [CUENTAS.ejecutor2]: 'Ejecutor 2',
  [CUENTAS.verificador1]: 'Verificador 1',
  [CUENTAS.verificador2]: 'Verificador 2',
  [CUENTAS.financiadorA]: 'Financiador A',
  [CUENTAS.financiadorB]: 'Financiador B',
  [CUENTAS.financiadorC]: 'Financiador C',
  [CUENTAS.visitante]: 'Visitante',
});

/** Saldo inicial de htPEN de los financiadores. El resto empieza en 0 (pueden usar el faucet). */
export const SALDO_INICIAL_FINANCIADOR = htPEN(10_000);

/** SepoliaETH simulado de cada cuenta (no se descuenta gas). */
export const ETH_INICIAL = 5n * 10n ** 17n; // 0.5

/**
 * URL absoluta de un archivo de ejemplo, calculada desde este módulo:
 * funciona con Live Server sin importar qué carpeta se abrió como raíz.
 * @param {string} ruta
 */
const enlace = (ruta) => new URL(`./archivos/${ruta}`, import.meta.url).href;

/**
 * Archivos ficticios con su SHA-256 correcto (bytes32 en minúsculas).
 * Los hashes se calcularon sobre los bytes exactos de cada archivo.
 */
export const ARCHIVOS = Object.freeze({
  metadatos: Object.freeze({
    sensoresIot: { ruta: 'metadatos/sensores-iot.json', hash: '0x79015a5a6481ca399949422f970825d49ae7a64280dd638e26a1d7514efd8727' },
    robotVelocista: { ruta: 'metadatos/robot-velocista.json', hash: '0x665187f26eddcce5f617fcbf9ae3b0c1406994329596bfcffef9cbe5df6fe613' },
    biblioteca: { ruta: 'metadatos/biblioteca-itinerante.json', hash: '0x5752e8bc98b1657e1ff0a07541660e274013b3545ad61df32f53bccfdb7d6bd5' },
    documental: { ruta: 'metadatos/documental-musica-andina.json', hash: '0x42b4feb8e82687fc15b6b9994e469ab343eb5c13f8b4542bf67dc652d9f4d745' },
    tutorias: { ruta: 'metadatos/tutorias-pares.json', hash: '0x88c8acb969afba72578fbdc9ff4822cd83be321e39d03637d1eb614b9775da68' },
    huerto: { ruta: 'metadatos/huerto-hidroponico.json', hash: '0xfb22501453fa07e738f2b5452d53ba6e15ee9a3a0acb9446c8d07d530a532be0' },
  }),
  evidencias: Object.freeze({
    robotHito1: { ruta: 'evidencias/robot-velocista-hito1.txt', hash: '0x98dca74ca8709f30b038f0821a7f0563de8a39516ee39e14b2b7b92dcf7ad449' },
    /** Copia ALTERADA de robotHito1 (cambia una cifra): su hash NO coincide con el registrado. */
    robotHito1Alterado: { ruta: 'evidencias/robot-velocista-hito1-alterado.txt', hash: '0xdfc1a9d05fdc970f3317033080a3fab932ae610fca63be73393403d62d274b1a' },
    documentalHito1: { ruta: 'evidencias/documental-hito1.txt', hash: '0xf8258591fb03dc7731061455eb5bc372b57d74d23b17647f801698fbdaf16dcd' },
    tutoriasHito1: { ruta: 'evidencias/tutorias-hito1.txt', hash: '0x131a62bef20851e4630e9c754756d192420a39754f1dc492a38b8b345be07fa0' },
    tutoriasHito2Intento1: { ruta: 'evidencias/tutorias-hito2-intento1.txt', hash: '0xb4c89750a5ecbe45c78ea151570da5b71d9034f1cd3e823db3e17488c01dcf56' },
    tutoriasHito2Intento2: { ruta: 'evidencias/tutorias-hito2-intento2.txt', hash: '0x4fca48c2e7c00723031beb6562307e5f77d3acfa862b0ac5270d1c79b3b8dda8' },
    huertoHito1: { ruta: 'evidencias/huerto-hito1.txt', hash: '0x3e8920473ab2c0e94aff1d3a98ba2043a2075884cb75943fe29160c8f8522e98' },
    huertoHito2: { ruta: 'evidencias/huerto-hito2.txt', hash: '0x8cda3cbadf34703a125f6157edc56c85839e4b6b761788f99199eb4587aca2ba' },
  }),
});

/**
 * @param {{ruta: string}} archivo
 * @returns {string} URL descargable del archivo.
 */
export const enlaceArchivo = (archivo) => enlace(archivo.ruta);

/** Ids de los proyectos de ejemplo y para qué sirven. */
export const PROYECTOS = Object.freeze({
  /** a) Financiando: 3,500 de 9,000 htPEN. Para probar aportes (Est. 3). */
  sensoresIot: 1,
  /** b) En ejecución: hito 1 en revisión de Verificador 1 (Est. 5). */
  robotVelocista: 2,
  /** Esperando que Verificador 1 acepte el encargo (Est. 5). */
  biblioteca: 3,
  /** Cancelado tras pagar el hito 1: reembolsos pendientes para A (1,875) y C (1,125) (Est. 3). */
  documental: 4,
  /** Completado: con un rechazo y un reenvío en el hito 2 (historial). */
  tutorias: 5,
  /** En ejecución: hito 2 rechazado, el ejecutor puede reenviar (Est. 4). */
  huerto: 6,
});

/**
 * Construye el estado inicial completo (proyectos, saldos, eventos y billetera simulada).
 * @param {number} ahoraReal Hora real en segundos en el momento del reinicio.
 */
export function crearEstadoInicial(ahoraReal) {
  const estado = estadoVacio();
  const motor = new MotorHitoFund(estado, { ahoraReal: () => ahoraReal });
  const R = ahoraReal; // hora de referencia: "ahora" al terminar de sembrar
  const C = CUENTAS;
  const M = ARCHIVOS.metadatos;
  const E = ARCHIVOS.evidencias;

  /** Mueve el reloj simulado a R + segundos (negativo = pasado). */
  const en = (/** @type {number} */ segundos) => { motor.e.desfaseTiempo = segundos; };
  /** @param {string} cuenta @param {string} metodo @param {...any} args */
  const tx = (cuenta, metodo, ...args) => motor.transaccion(cuenta, /** @type {any} */ (metodo), ...args);
  /** approve + depositar */
  const aportar = (/** @type {string} */ cuenta, /** @type {number} */ id, /** @type {number} */ monto) => {
    tx(cuenta, 'approve', htPEN(monto));
    tx(cuenta, 'depositar', id, htPEN(monto));
  };
  /**
   * @param {string} ejecutor
   * @param {object} d
   */
  const crear = (ejecutor, d) => tx(ejecutor, 'crearProyecto',
    {
      titulo: d.titulo,
      categoria: d.categoria,
      verificador: d.verificador,
      meta: htPEN(d.hitos.reduce((/** @type {number} */ s, /** @type {any} */ h) => s + h.monto, 0)),
      fechaLimiteAceptacion: R + d.aceptacion,
      fechaLimiteFinanciacion: R + d.financiacion,
      plazoRevision: d.plazoRevision,
      metadatosURI: enlaceArchivo(d.metadatos),
      metadatosHash: d.metadatos.hash,
    },
    d.hitos.map((/** @type {any} */ h) => h.entregable),
    d.hitos.map((/** @type {any} */ h) => htPEN(h.monto)),
    d.hitos.map((/** @type {any} */ h) => R + h.fecha),
  ).resultado;

  // ---- Saldos iniciales ----
  for (const direccion of Object.values(C)) estado.eth[direccion] = ETH_INICIAL;
  for (const f of [C.financiadorA, C.financiadorB, C.financiadorC]) motor._mint(f, SALDO_INICIAL_FINANCIADOR);

  // ---- Creación (hace 25 días) ----
  en(-25 * D);
  const sensores = crear(C.ejecutor1, {
    titulo: 'Sensores IoT agroindustriales', categoria: 'Empresarial', verificador: C.verificador1,
    aceptacion: 2 * D, financiacion: 14 * D, plazoRevision: 5 * D, metadatos: M.sensoresIot,
    hitos: [
      { entregable: 'Prototipo de nodo sensor', monto: 3000, fecha: 30 * D },
      { entregable: 'Despliegue piloto en 3 parcelas', monto: 4000, fecha: 60 * D },
      { entregable: 'Informe de resultados', monto: 2000, fecha: 90 * D },
    ],
  });
  en(-25 * D + 1 * H);
  const robot = crear(C.ejecutor1, {
    titulo: 'Robot velocista', categoria: 'Universitario', verificador: C.verificador1,
    aceptacion: -24 * D + 12 * H, financiacion: -22 * D, plazoRevision: 3 * D, metadatos: M.robotVelocista,
    hitos: [
      { entregable: 'Chasis y motores ensamblados', monto: 800, fecha: 3 * D },
      { entregable: 'Sensores y control PID calibrados', monto: 1000, fecha: 10 * D },
      { entregable: 'Participación en la competencia', monto: 600, fecha: 17 * D },
    ],
  });
  en(-25 * D + 2 * H);
  const biblioteca = crear(C.ejecutor2, {
    titulo: 'Biblioteca comunitaria itinerante', categoria: 'Social', verificador: C.verificador1,
    aceptacion: 5 * D, financiacion: 20 * D, plazoRevision: 4 * D, metadatos: M.biblioteca,
    hitos: [
      { entregable: 'Vehículo adaptado y 300 libros', monto: 1800, fecha: 50 * D },
      { entregable: 'Tres meses de recorridos', monto: 1200, fecha: 80 * D },
    ],
  });
  en(-25 * D + 3 * H);
  const documental = crear(C.ejecutor2, {
    titulo: 'Documental de música andina', categoria: 'Independiente', verificador: C.verificador2,
    aceptacion: -24 * D + 12 * H, financiacion: -22 * D, plazoRevision: 3 * D, metadatos: M.documental,
    hitos: [
      { entregable: 'Guion y plan de rodaje', monto: 1000, fecha: -12 * D },
      { entregable: 'Rodaje', monto: 1500, fecha: 10 * D },
      { entregable: 'Montaje final', monto: 1500, fecha: 20 * D },
    ],
  });
  en(-25 * D + 4 * H);
  const tutorias = crear(C.ejecutor2, {
    titulo: 'App de tutorías entre pares', categoria: 'Universitario', verificador: C.verificador2,
    aceptacion: -24 * D + 12 * H, financiacion: -22 * D, plazoRevision: 3 * D, metadatos: M.tutorias,
    hitos: [
      { entregable: 'Prototipo navegable', monto: 700, fecha: -15 * D },
      { entregable: 'Piloto con usuarios', monto: 500, fecha: -6 * D },
    ],
  });
  en(-25 * D + 5 * H);
  const huerto = crear(C.ejecutor1, {
    titulo: 'Huerto urbano hidropónico', categoria: 'Empresarial', verificador: C.verificador2,
    aceptacion: -24 * D + 12 * H, financiacion: -22 * D, plazoRevision: 4 * D, metadatos: M.huerto,
    hitos: [
      { entregable: 'Estructura NFT instalada', monto: 2000, fecha: -10 * D },
      { entregable: 'Primera cosecha', monto: 2000, fecha: 7 * D },
      { entregable: 'Primera venta', monto: 1000, fecha: 21 * D },
    ],
  });

  // ---- Aceptaciones (hace 24 días) ----
  en(-24 * D);
  tx(C.verificador1, 'aceptarVerificador', robot);
  tx(C.verificador2, 'aceptarVerificador', documental);
  tx(C.verificador2, 'aceptarVerificador', tutorias);
  tx(C.verificador2, 'aceptarVerificador', huerto);

  // ---- Financiación completa (hace 23 días) ----
  en(-23 * D);
  aportar(C.financiadorA, robot, 1500);
  aportar(C.financiadorB, robot, 900);
  aportar(C.financiadorA, documental, 2500);
  aportar(C.financiadorC, documental, 1500);
  aportar(C.financiadorC, tutorias, 1200);
  aportar(C.financiadorB, huerto, 3000);
  aportar(C.financiadorC, huerto, 2000);

  // ---- Ejecución ----
  en(-18 * D);
  tx(C.ejecutor2, 'presentarEvidencia', tutorias, 0, enlaceArchivo(E.tutoriasHito1), E.tutoriasHito1.hash);
  en(-17 * D);
  tx(C.verificador2, 'aprobarHito', tutorias);

  en(-14 * D);
  tx(C.ejecutor2, 'presentarEvidencia', documental, 0, enlaceArchivo(E.documentalHito1), E.documentalHito1.hash);
  en(-13 * D);
  tx(C.verificador2, 'aprobarHito', documental);

  en(-12 * D);
  tx(C.ejecutor1, 'presentarEvidencia', huerto, 0, enlaceArchivo(E.huertoHito1), E.huertoHito1.hash);
  en(-11 * D);
  tx(C.verificador2, 'aprobarHito', huerto);

  en(-9 * D);
  tx(C.ejecutor2, 'presentarEvidencia', tutorias, 1, enlaceArchivo(E.tutoriasHito2Intento1), E.tutoriasHito2Intento1.hash);
  en(-8 * D);
  tx(C.verificador2, 'rechazarHito', tutorias, 'Falta el video de demostración del piloto.');
  en(-7 * D);
  tx(C.ejecutor2, 'presentarEvidencia', tutorias, 1, enlaceArchivo(E.tutoriasHito2Intento2), E.tutoriasHito2Intento2.hash);
  en(-7 * D + 12 * H);
  tx(C.verificador2, 'aprobarHito', tutorias); // → Completado

  en(-4 * D);
  tx(C.ejecutor2, 'cancelar', documental); // → Cancelado, saldo 3,000 htPEN

  en(-3 * D);
  tx(C.verificador1, 'aceptarVerificador', sensores);
  tx(C.ejecutor1, 'presentarEvidencia', huerto, 1, enlaceArchivo(E.huertoHito2), E.huertoHito2.hash);
  en(-2 * D);
  tx(C.verificador2, 'rechazarHito', huerto, 'La evidencia no muestra el sistema de riego funcionando; adjunta un video.');
  aportar(C.financiadorA, sensores, 2000);
  en(-1 * D);
  aportar(C.financiadorB, sensores, 1500);

  en(-1 * H);
  tx(C.ejecutor1, 'presentarEvidencia', robot, 0, enlaceArchivo(E.robotHito1), E.robotHito1.hash);

  en(0);
  void biblioteca; // queda esperando la aceptación de Verificador 1

  return {
    version: VERSION_DATOS,
    ...motor.e,
    /** Billetera simulada (lo que en la realidad maneja MetaMask). */
    sim: {
      cuentas: Object.values(C).map((direccion) => ({ direccion, nombre: NOMBRES_CUENTAS[direccion] })),
      cuentaActiva: C.financiadorA,
      conectada: false,
      chainId: RED_ESPERADA.chainId,
    },
  };
}

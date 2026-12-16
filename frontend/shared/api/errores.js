// @ts-check
/**
 * HitoFund · errores de la interfaz común.
 *
 * Toda función de la interfaz que falla rechaza con un `HitoFundError`.
 * Las pantallas deben decidir por `error.codigo` (estable) y mostrar `error.mensaje`.
 *
 * @module shared/api/errores
 */

import { ERRORES_CONTRATO } from './contrato.js';

/**
 * De dónde viene el error.
 * - contrato:   el contrato revirtió (un `require`); `motivoContrato` trae el texto exacto.
 * - billetera:  no hay cuenta conectada o el usuario rechazó la firma.
 * - red:        la billetera está en otra red.
 * - validacion: los datos no tienen el formato que exige la interfaz o el ABI (p. ej. un monto que no es bigint).
 * - adaptador:  función no implementada, función solo de simulación o error inesperado.
 * @typedef {'contrato' | 'billetera' | 'red' | 'validacion' | 'adaptador'} OrigenError
 */

/** Errores que no vienen de un `require` del contrato. */
export const ERRORES_PROPIOS = Object.freeze({
  BILLETERA_NO_CONECTADA: { origen: 'billetera', mensaje: 'Conecta tu billetera para continuar.' },
  FIRMA_RECHAZADA: { origen: 'billetera', mensaje: 'Rechazaste la operación en la billetera.' },
  SIN_BILLETERA: { origen: 'billetera', mensaje: 'No se encontró MetaMask. Instala la extensión y recarga la página.' },
  SEPOLIA_NO_ANADIDA: { origen: 'red', mensaje: 'Sepolia no está añadida en MetaMask. Activa las redes de prueba en MetaMask y vuelve a intentarlo.' },
  RED_INCORRECTA: { origen: 'red', mensaje: 'Tu billetera está en otra red. Cambia a Sepolia.' },
  FORMATO_INVALIDO: { origen: 'validacion', mensaje: 'Los datos enviados no tienen el formato correcto.' },
  NO_IMPLEMENTADO: { origen: 'adaptador', mensaje: 'Esto en modo blockchain todavía no está implementado. Usa el modo mock (frontend/config/modo.js).' },
  MODO_SIMULACION: { origen: 'adaptador', mensaje: 'Esta función solo existe en el modo simulación.' },
  DESCONOCIDO: { origen: 'adaptador', mensaje: 'Ocurrió un error inesperado.' },
});

/** @typedef {import('./contrato.js').CodigoErrorContrato | keyof typeof ERRORES_PROPIOS} CodigoError */

export class HitoFundError extends Error {
  /**
   * @param {object} p
   * @param {CodigoError} p.codigo         Código estable para decidir en el código.
   * @param {string} p.mensaje             Texto amigable para mostrar.
   * @param {OrigenError} p.origen
   * @param {string|null} [p.motivoContrato] Texto exacto del `require` (solo origen 'contrato').
   * @param {string} [p.detalle]           Información técnica adicional.
   * @param {unknown} [p.causa]            Error original, si lo hay.
   */
  constructor({ codigo, mensaje, origen, motivoContrato = null, detalle, causa }) {
    super(detalle ? `${mensaje} (${detalle})` : mensaje);
    this.name = 'HitoFundError';
    /** @type {CodigoError} */
    this.codigo = codigo;
    /** Texto amigable, sin detalles técnicos. */
    this.mensaje = mensaje;
    /** @type {OrigenError} */
    this.origen = origen;
    /** @type {string|null} */
    this.motivoContrato = motivoContrato;
    this.detalle = detalle ?? null;
    this.causa = causa;
  }
}

/**
 * Error equivalente al `require` del contrato identificado por `codigo`.
 * @param {import('./contrato.js').CodigoErrorContrato} codigo
 */
export function errorContrato(codigo) {
  const def = ERRORES_CONTRATO[codigo];
  if (!def) throw new Error(`Código de error de contrato desconocido: ${codigo}`);
  return new HitoFundError({ codigo, mensaje: def.mensaje, origen: 'contrato', motivoContrato: def.motivo });
}

/**
 * Error que no viene del contrato.
 * @param {keyof typeof ERRORES_PROPIOS} codigo
 * @param {string} [detalle]
 * @param {unknown} [causa]
 */
export function errorPropio(codigo, detalle, causa) {
  const def = ERRORES_PROPIOS[codigo];
  if (!def) throw new Error(`Código de error desconocido: ${codigo}`);
  return new HitoFundError({ codigo, mensaje: def.mensaje, origen: /** @type {OrigenError} */ (def.origen), detalle, causa });
}

/**
 * Traduce el texto de un `revert` (por ejemplo, el que devolverá ethers.js) a un HitoFundError.
 * Lo usará el adaptador blockchain.
 * @param {string} motivo
 * @param {unknown} [causa]
 */
export function errorDesdeMotivo(motivo, causa) {
  for (const [codigo, def] of Object.entries(ERRORES_CONTRATO)) {
    if (def.motivo === motivo) {
      const error = errorContrato(/** @type {import('./contrato.js').CodigoErrorContrato} */ (codigo));
      error.causa = causa;
      return error;
    }
  }
  return errorPropio('DESCONOCIDO', motivo, causa);
}

/**
 * Convierte cualquier error en HitoFundError (útil en un `catch` de pantalla).
 * @param {unknown} error
 * @returns {HitoFundError}
 */
export function comoHitoFundError(error) {
  if (error instanceof HitoFundError) return error;
  const texto = error instanceof Error ? error.message : String(error);
  return errorPropio('DESCONOCIDO', texto, error);
}

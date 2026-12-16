// @ts-check
/**
 * HitoFund · acceso a la billetera del navegador (MetaMask, EIP-1193).
 *
 * Detecta MetaMask y traduce sus errores al formato de la interfaz común.
 * Nunca pide ni guarda claves privadas ni frases de recuperación.
 *
 * Las pantallas NO importan este archivo: usan `api` desde shared/api/index.js.
 *
 * @module shared/wallet/billetera
 */

import { errorPropio, HitoFundError } from '../api/errores.js';

/**
 * Proveedor EIP-1193.
 * @typedef {object} ProveedorEip1193
 * @property {(p: {method: string, params?: unknown[]}) => Promise<any>} request
 * @property {(evento: string, fn: (valor: any) => void) => void} [on]
 */

/**
 * Busca MetaMask. Primero con EIP-6963, que distingue billeteras cuando hay varias
 * instaladas; si no, en window.ethereum.
 * @param {any} [ventana]
 * @returns {ProveedorEip1193|null}
 */
export function detectarMetaMask(ventana = globalThis.window) {
  if (!ventana) return null;

  /** @type {any} */
  let anunciado = null;
  const alAnunciar = (/** @type {any} */ e) => {
    if (e.detail?.info?.rdns === 'io.metamask') anunciado = e.detail.provider;
  };
  if (ventana.addEventListener && ventana.dispatchEvent) {
    ventana.addEventListener('eip6963:announceProvider', alAnunciar);
    // Las billeteras responden de forma síncrona a esta petición.
    ventana.dispatchEvent(new Event('eip6963:requestProvider'));
    ventana.removeEventListener('eip6963:announceProvider', alAnunciar);
  }
  if (anunciado) return anunciado;

  const inyectado = ventana.ethereum;
  if (!inyectado) return null;
  const candidatos = Array.isArray(inyectado.providers) ? inyectado.providers : [inyectado];
  return candidatos.find((/** @type {any} */ p) => p?.isMetaMask) ?? null;
}

/**
 * Código numérico del error de la billetera, aunque venga envuelto.
 * @param {any} error
 */
function codigoDe(error) {
  return error?.data?.originalError?.code ?? error?.info?.error?.code ?? error?.error?.code ?? error?.code;
}

/**
 * Traduce un error de MetaMask (o de ethers) a HitoFundError.
 * @param {unknown} error
 * @returns {HitoFundError}
 */
export function errorDeBilletera(error) {
  if (error instanceof HitoFundError) return error;
  const e = /** @type {any} */ (error);
  const codigo = codigoDe(e);
  if (codigo === 4001 || codigo === 'ACTION_REJECTED') return errorPropio('FIRMA_RECHAZADA', undefined, error);
  if (codigo === 4902) return errorPropio('SEPOLIA_NO_ANADIDA', undefined, error);
  if (codigo === -32002) {
    return errorPropio('DESCONOCIDO', 'ya hay una solicitud pendiente: ábrela en MetaMask', error);
  }
  return errorPropio('DESCONOCIDO', e?.message ?? String(error), error);
}

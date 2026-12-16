// @ts-check
/**
 * HitoFund · carga de ethers.js v6 desde CDN, con versión exacta.
 *
 * Se importa solo cuando el adaptador blockchain la necesita, para que el modo mock
 * funcione sin depender del CDN.
 *
 * @module shared/blockchain/ethers
 */

export const URL_ETHERS = 'https://cdn.jsdelivr.net/npm/ethers@6.15.0/dist/ethers.min.js';

/** @returns {Promise<any>} el módulo de ethers */
export function cargarEthers() {
  return import(URL_ETHERS);
}

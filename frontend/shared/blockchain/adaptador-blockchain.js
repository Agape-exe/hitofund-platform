// @ts-check
/**
 * HitoFund · adaptador BLOCKCHAIN (pendiente, Estudiante 2).
 *
 * Todavía no está implementado: cada función lanza NO_IMPLEMENTADO con un mensaje claro.
 * Cuando se implemente (MetaMask + ethers.js + ABI), debe cumplir la misma interfaz
 * documentada en shared/api/interfaz.js y traducir los `revert` con errorDesdeMotivo().
 *
 * @module shared/blockchain/adaptador-blockchain
 */

import { METODOS_API } from '../api/interfaz.js';
import { errorPropio } from '../api/errores.js';

/** @returns {import('../api/interfaz.js').HitoFundApi} */
export function crearAdaptadorBlockchain() {
  /** @type {Record<string, any>} */
  const api = { modo: 'blockchain', simulacion: null };
  for (const nombre of Object.keys(METODOS_API)) {
    api[nombre] = nombre === 'escuchar'
      ? () => { throw errorPropio('NO_IMPLEMENTADO', `api.${nombre}()`); }
      : async () => { throw errorPropio('NO_IMPLEMENTADO', `api.${nombre}()`); };
  }
  return /** @type {any} */ (api);
}

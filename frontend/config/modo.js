// @ts-check
/**
 * HitoFund · selector de modo de la interfaz común.
 *
 * - 'mock':       datos simulados en el navegador (sin MetaMask ni contratos). Úsalo para desarrollar.
 * - 'blockchain': MetaMask + contratos en Sepolia. El adaptador incluye token y HitoFund;
 *   las operaciones de contrato lanzan NO_IMPLEMENTADO si falta una dirección en contratos.js.
 *
 * Cambia solo esta línea para pasar de un modo a otro.
 * @type {'mock' | 'blockchain'}
 */
export const MODO = 'blockchain';

// @ts-check
/**
 * HitoFund · selector de modo de la interfaz común.
 *
 * - 'mock':       datos simulados en el navegador (sin MetaMask ni contratos). Úsalo para desarrollar.
 * - 'blockchain': MetaMask + contratos en Sepolia. Por ahora solo billetera y red; el resto
 *   lanza NO_IMPLEMENTADO.
 *
 * Cambia solo esta línea para pasar de un modo a otro.
 * @type {'mock' | 'blockchain'}
 */
export const MODO = 'mock';

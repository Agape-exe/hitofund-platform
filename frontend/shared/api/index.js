// @ts-check
/**
 * HitoFund · punto de entrada de la interfaz común.
 *
 * Las pantallas importan desde aquí y NUNCA desde mocks/ ni blockchain/:
 *
 *   import { api, aUnidades, formatearMonto } from '../shared/api/index.js';
 *   const cuenta = await api.conectar();
 *
 * El adaptador se elige en frontend/config/modo.js.
 *
 * @module shared/api
 */

import { MODO } from '../../config/modo.js';
import { verificarAdaptador } from './interfaz.js';
import { crearAdaptadorMock } from '../mocks/adaptador-mock.js';
import { crearAdaptadorBlockchain } from '../blockchain/adaptador-blockchain.js';
import { montarPanelSimulacion } from '../mocks/panel-simulacion.js';

export * from './contrato.js';
export * from './errores.js';
export * from './formato.js';
export { METODOS_API, verificarAdaptador } from './interfaz.js';

/**
 * Crea un adaptador para el modo indicado.
 * @param {'mock' | 'blockchain'} [modo]
 * @returns {import('./interfaz.js').HitoFundApi}
 */
export function crearApi(modo = MODO) {
  if (modo === 'mock') return verificarAdaptador(crearAdaptadorMock());
  if (modo === 'blockchain') return verificarAdaptador(crearAdaptadorBlockchain());
  throw new Error(`Modo desconocido en frontend/config/modo.js: "${modo}" (usa 'mock' o 'blockchain')`);
}

/** La interfaz común, lista para usar. @type {import('./interfaz.js').HitoFundApi} */
export const api = crearApi();

if (api.modo === 'mock') {
  console.info('%cHitoFund · MODO SIMULACIÓN: datos ficticios, sin MetaMask ni contratos reales.',
    'background:#e0a100;color:#000;padding:2px 6px;border-radius:3px;font-weight:bold');
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => montarPanelSimulacion(api));
    } else {
      montarPanelSimulacion(api);
    }
  }
}

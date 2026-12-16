// @ts-check
/** Página de prueba de la billetera. Usa siempre el adaptador blockchain. */

import { crearApi, formatearEth, formatearFecha, comoHitoFundError } from '../shared/api/index.js';

const api = crearApi('blockchain');
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {unknown} error */
function mostrarError(error) {
  const e = comoHitoFundError(error);
  $('error').textContent = `${e.codigo}: ${e.mensaje}${e.detalle ? ` (${e.detalle})` : ''}`;
  console.error(e, e.causa);
}

/** Muestra un dato; si falla, muestra el código del error. @param {string} id @param {() => Promise<string>} leer */
async function mostrar(id, leer) {
  try {
    $(id).textContent = await leer();
  } catch (error) {
    $(id).textContent = `— ${comoHitoFundError(error).codigo}`;
    mostrarError(error);
  }
}

async function actualizar() {
  $('error').textContent = '';
  await mostrar('cuenta', async () => (await api.obtenerCuenta()) ?? 'No conectada');
  await mostrar('red', async () => {
    const red = await api.obtenerRed();
    return `${red.nombre} · chainId ${red.chainId}`;
  });
  await mostrar('saldo', async () => (await api.obtenerCuenta()) ? formatearEth(await api.obtenerSaldoEth()) : '—');
  await mostrar('hora', async () => formatearFecha(await api.obtenerTiempo()));
}

/** @param {string} id @param {() => Promise<unknown>} accion */
function alPulsar(id, accion) {
  $(id).addEventListener('click', async () => {
    $('error').textContent = '';
    try {
      await accion();
      await actualizar();
    } catch (error) {
      mostrarError(error);
    }
  });
}

/** @param {string} texto */
function anotar(texto) {
  const item = document.createElement('li');
  item.textContent = `${new Date().toLocaleTimeString()} · ${texto}`;
  $('avisos').prepend(item);
}

alPulsar('conectar', () => api.conectar());
alPulsar('desconectar', () => api.desconectar());
alPulsar('cambiar-red', () => api.cambiarRed());
alPulsar('actualizar', async () => {});

api.escuchar('cuenta', (cuenta) => { anotar(`cuenta: ${cuenta ?? 'ninguna'}`); actualizar(); });
api.escuchar('red', (chainId) => { anotar(`red: chainId ${chainId}`); actualizar(); });

actualizar();

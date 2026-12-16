// @ts-check
/**
 * HitoFund · adaptador BLOCKCHAIN (Estudiante 2).
 *
 * Implementado: billetera y red (conectar, desconectar, obtenerCuenta, obtenerRed,
 * cambiarRed, obtenerSaldoEth, obtenerTiempo y escuchar).
 * Pendiente: token y contratos. Esas funciones lanzan NO_IMPLEMENTADO. Al
 * implementarlas, traducir los `revert` con errorDesdeMotivo().
 *
 * @module shared/blockchain/adaptador-blockchain
 */

import { METODOS_API } from '../api/interfaz.js';
import { RED_ESPERADA } from '../api/contrato.js';
import { errorPropio } from '../api/errores.js';
import { normalizarDireccion } from '../api/formato.js';
import { detectarMetaMask, errorDeBilletera } from '../wallet/billetera.js';
import { cargarEthers } from './ethers.js';

/** Recuerda que el usuario pulsó "desconectar" (MetaMask sigue autorizando el sitio). */
export const CLAVE_DESCONECTADO = 'hitofund:billetera-desconectada';
const TIPOS_EVENTO = ['cuenta', 'red', 'datos'];

/**
 * @param {object} [opciones] Solo para pruebas; las pantallas usan los valores por defecto.
 * @param {() => import('../wallet/billetera.js').ProveedorEip1193|null} [opciones.obtenerProveedor]
 * @param {() => Promise<any>} [opciones.ethers]
 * @param {Pick<Storage, 'getItem'|'setItem'|'removeItem'>} [opciones.almacenamiento]
 * @returns {import('../api/interfaz.js').HitoFundApi}
 */
export function crearAdaptadorBlockchain(opciones = {}) {
  const {
    obtenerProveedor = detectarMetaMask,
    ethers = cargarEthers,
    almacenamiento = globalThis.localStorage,
  } = opciones;

  /** @type {Record<string, Set<Function>>} */
  const oyentes = { cuenta: new Set(), red: new Set(), datos: new Set() };
  /** Última cuenta avisada, para no repetir el aviso. @type {string|null|undefined} */
  let ultimaCuenta;
  let suscrito = false;

  const desconectadoLocal = () => almacenamiento?.getItem(CLAVE_DESCONECTADO) === '1';

  /** @param {'cuenta'|'red'} tipo @param {unknown} valor */
  function notificar(tipo, valor) {
    for (const fn of oyentes[tipo]) {
      try {
        fn(valor);
      } catch (error) {
        console.error('[HitoFund] Error en un oyente de', tipo, error);
      }
    }
  }

  /** @param {string|null} cuenta */
  function avisarCuenta(cuenta) {
    if (cuenta === ultimaCuenta) return;
    ultimaCuenta = cuenta;
    notificar('cuenta', cuenta);
  }

  /** Escucha a MetaMask una sola vez. */
  function suscribir() {
    if (suscrito) return;
    const proveedor = obtenerProveedor();
    if (!proveedor?.on) return;
    suscrito = true;
    proveedor.on('accountsChanged', (/** @type {string[]} */ cuentas) => {
      avisarCuenta(desconectadoLocal() || !cuentas?.length ? null : normalizarDireccion(cuentas[0]));
    });
    proveedor.on('chainChanged', (/** @type {string} */ chainId) => notificar('red', Number(chainId)));
  }

  function exigirProveedor() {
    const proveedor = obtenerProveedor();
    if (!proveedor) throw errorPropio('SIN_BILLETERA');
    return proveedor;
  }

  /** @param {string} method @param {unknown[]} [params] */
  async function pedir(method, params) {
    const proveedor = exigirProveedor();
    try {
      return await proveedor.request(params ? { method, params } : { method });
    } catch (error) {
      throw errorDeBilletera(error);
    }
  }

  async function cuentaConectada() {
    if (desconectadoLocal() || !obtenerProveedor()) return null;
    const cuentas = await pedir('eth_accounts');
    return cuentas?.length ? normalizarDireccion(cuentas[0]) : null;
  }

  async function chainIdActual() {
    return Number(await pedir('eth_chainId'));
  }

  /**
   * Lee de la cadena con ethers, solo si MetaMask está en Sepolia.
   * @param {(proveedor: any) => Promise<any>} lectura
   */
  async function leerEnSepolia(lectura) {
    const eip1193 = exigirProveedor();
    if (await chainIdActual() !== RED_ESPERADA.chainId) throw errorPropio('RED_INCORRECTA');
    try {
      const { BrowserProvider } = await ethers();
      // Uno nuevo por lectura: así no arrastra la red anterior.
      return await lectura(new BrowserProvider(eip1193, 'any'));
    } catch (error) {
      throw errorDeBilletera(error);
    }
  }

  /** @type {Record<string, any>} */
  const api = { modo: 'blockchain', simulacion: null };
  for (const nombre of Object.keys(METODOS_API)) {
    api[nombre] = async () => { throw errorPropio('NO_IMPLEMENTADO', `api.${nombre}()`); };
  }

  Object.assign(api, {
    async conectar() {
      const cuentas = await pedir('eth_requestAccounts');
      if (!cuentas?.length) throw errorPropio('BILLETERA_NO_CONECTADA');
      almacenamiento?.removeItem(CLAVE_DESCONECTADO);
      const cuenta = normalizarDireccion(cuentas[0]);
      avisarCuenta(cuenta);
      return cuenta;
    },

    async desconectar() {
      if (!await cuentaConectada()) return;
      almacenamiento?.setItem(CLAVE_DESCONECTADO, '1');
      avisarCuenta(null);
    },

    obtenerCuenta: cuentaConectada,

    async obtenerRed() {
      const chainId = await chainIdActual();
      const esCorrecta = chainId === RED_ESPERADA.chainId;
      return { chainId, nombre: esCorrecta ? RED_ESPERADA.nombre : `Red desconocida (${chainId})`, esCorrecta };
    },

    async cambiarRed() {
      await pedir('wallet_switchEthereumChain', [{ chainId: RED_ESPERADA.chainIdHex }]);
    },

    async obtenerSaldoEth(/** @type {string|undefined|null} */ direccion) {
      let cuenta;
      if (direccion === undefined || direccion === null) {
        exigirProveedor();
        cuenta = await cuentaConectada();
        if (!cuenta) throw errorPropio('BILLETERA_NO_CONECTADA');
      } else {
        cuenta = normalizarDireccion(direccion);
      }
      return leerEnSepolia((p) => p.getBalance(cuenta));
    },

    async obtenerTiempo() {
      return leerEnSepolia(async (p) => (await p.getBlock('latest')).timestamp);
    },

    /** @param {'cuenta'|'red'|'datos'} tipo @param {(valor?: any) => void} fn */
    escuchar(tipo, fn) {
      if (!TIPOS_EVENTO.includes(tipo)) {
        throw errorPropio('FORMATO_INVALIDO', `tipo debe ser uno de: ${TIPOS_EVENTO.join(', ')}`);
      }
      if (typeof fn !== 'function') throw errorPropio('FORMATO_INVALIDO', 'fn debe ser una función');
      // 'datos' todavía no avisa nada: aún no hay transacciones en este modo.
      suscribir();
      oyentes[tipo].add(fn);
      return () => { oyentes[tipo].delete(fn); };
    },
  });

  return /** @type {any} */ (api);
}

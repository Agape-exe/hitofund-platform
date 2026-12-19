// @ts-check
/**
 * Pruebas de billetera y red del adaptador blockchain, con un proveedor EIP-1193
 * simulado. No usan MetaMask ni la red. Las lecturas cargan ethers desde el CDN.
 */

import { grupo, prueba, igual, verdadero, falla, ejecutar } from './mini-runner.js';
import { verificarAdaptador } from '../../frontend/shared/api/index.js';
import { crearAdaptadorBlockchain } from '../../frontend/shared/blockchain/adaptador-blockchain.js';
import { detectarMetaMask } from '../../frontend/shared/wallet/billetera.js';

const CUENTA = '0xAbCd00000000000000000000000000000000Ef12';
const CUENTA_MIN = CUENTA.toLowerCase();
const OTRA = '0x1111111111111111111111111111111111111111';
const SEPOLIA = '0xaa36a7';
const HORA = 1_800_000_000;
const ceros = (/** @type {number} */ bytes) => '0x' + '00'.repeat(bytes);

/** @param {number} code */
const errorRpc = (code) => Object.assign(new Error(`rpc ${code}`), { code });

/** MetaMask simulada. */
function proveedorSimulado({ chainId = SEPOLIA, cuentas = [CUENTA], autorizado = false } = {}) {
  /** @type {Record<string, Function[]>} */
  const oyentes = {};
  const p = {
    chainId,
    cuentas,
    autorizado,
    /** @type {{method: string, params?: any[]}[]} */
    llamadas: [],
    /** Error que lanzará cada método. @type {Record<string, Error>} */
    fallos: {},
    on(/** @type {string} */ evento, /** @type {Function} */ fn) { (oyentes[evento] ??= []).push(fn); },
    emitir(/** @type {string} */ evento, /** @type {any} */ valor) { (oyentes[evento] ?? []).forEach((fn) => fn(valor)); },
    cuantos: (/** @type {string} */ evento) => oyentes[evento]?.length ?? 0,
    async request(/** @type {{method: string, params?: any[]}} */ peticion) {
      const { method, params } = peticion;
      p.llamadas.push(peticion);
      if (p.fallos[method]) throw p.fallos[method];
      switch (method) {
        case 'eth_requestAccounts': p.autorizado = true; return p.cuentas;
        case 'eth_accounts': return p.autorizado ? p.cuentas : [];
        case 'eth_chainId': return p.chainId;
        case 'wallet_switchEthereumChain': p.chainId = params?.[0].chainId; p.emitir('chainChanged', p.chainId); return null;
        case 'eth_getBalance': return '0xde0b6b3a7640000'; // 1 ETH
        case 'eth_blockNumber': return '0x1';
        case 'eth_getBlockByNumber': return {
          number: '0x1', hash: ceros(32), parentHash: ceros(32), nonce: ceros(8), difficulty: '0x0',
          gasLimit: '0x1c9c380', gasUsed: '0x0', miner: ceros(20), extraData: '0x', baseFeePerGas: '0x1',
          timestamp: '0x' + HORA.toString(16), transactions: [],
        };
        default: throw errorRpc(-32601);
      }
    },
  };
  return p;
}

function memoria() {
  /** @type {Map<string, string>} */
  const m = new Map();
  return {
    getItem: (/** @type {string} */ k) => m.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => { m.set(k, v); },
    removeItem: (/** @type {string} */ k) => { m.delete(k); },
  };
}

/** @param {ReturnType<typeof proveedorSimulado>|null} proveedor */
function adaptador(proveedor, almacenamiento = memoria()) {
  return crearAdaptadorBlockchain({
    obtenerProveedor: () => proveedor,
    almacenamiento,
    contratos: { hitoFund: '', token: '', bloqueDespliegue: 0, rpcLectura: '' },
  });
}

grupo('Billetera', () => {
  prueba('el adaptador implementa toda la interfaz', () => {
    verificarAdaptador(adaptador(proveedorSimulado()));
  });

  prueba('conectar pide permiso y devuelve la dirección en minúsculas', async () => {
    const p = proveedorSimulado();
    const api = adaptador(p);
    igual(await api.obtenerCuenta(), null);
    igual(await api.conectar(), CUENTA_MIN);
    igual(await api.obtenerCuenta(), CUENTA_MIN);
    verdadero(p.llamadas.some((l) => l.method === 'eth_requestAccounts'), 'pide eth_requestAccounts');
  });

  prueba('desconectar olvida la cuenta, incluso al recargar, hasta volver a conectar', async () => {
    const p = proveedorSimulado({ autorizado: true });
    const guardado = memoria();
    await adaptador(p, guardado).desconectar();
    const recargada = adaptador(p, guardado);
    igual(await recargada.obtenerCuenta(), null);
    await falla(recargada.obtenerSaldoEth(), 'BILLETERA_NO_CONECTADA');
    await recargada.conectar();
    igual(await recargada.obtenerCuenta(), CUENTA_MIN);
  });

  prueba('sin MetaMask: conectar y las lecturas fallan con SIN_BILLETERA', async () => {
    const api = adaptador(null);
    igual(await api.obtenerCuenta(), null);
    await api.desconectar();
    await falla(api.conectar(), 'SIN_BILLETERA');
    await falla(api.obtenerRed(), 'SIN_BILLETERA');
    await falla(api.cambiarRed(), 'SIN_BILLETERA');
    await falla(api.obtenerSaldoEth(), 'SIN_BILLETERA');
    await falla(api.obtenerTiempo(), 'SIN_BILLETERA');
    api.escuchar('cuenta', () => {})();
  });

  prueba('firma rechazada al conectar y al cambiar de red', async () => {
    const p = proveedorSimulado({ chainId: '0x1' });
    p.fallos.eth_requestAccounts = errorRpc(4001);
    p.fallos.wallet_switchEthereumChain = errorRpc(4001);
    const api = adaptador(p);
    await falla(api.conectar(), 'FIRMA_RECHAZADA');
    await falla(api.cambiarRed(), 'FIRMA_RECHAZADA');
  });

  prueba('una solicitud ya pendiente se explica en el detalle', async () => {
    const p = proveedorSimulado();
    p.fallos.eth_requestAccounts = errorRpc(-32002);
    const error = await falla(adaptador(p).conectar(), 'DESCONOCIDO');
    verdadero(error.message.includes('pendiente'), error.message);
  });

  prueba('detectarMetaMask ignora otras billeteras', () => {
    const metamask = { isMetaMask: true };
    igual(detectarMetaMask({}), null);
    igual(detectarMetaMask({ ethereum: {} }), null);
    verdadero(detectarMetaMask({ ethereum: metamask }) === metamask, 'window.ethereum');
    verdadero(detectarMetaMask({ ethereum: { providers: [{}, metamask] } }) === metamask, 'varias billeteras');
  });

  prueba('detectarMetaMask prefiere el anuncio EIP-6963 de MetaMask', () => {
    const metamask = {};
    const ventana = Object.assign(new EventTarget(), { ethereum: { isMetaMask: true } });
    ventana.addEventListener('eip6963:requestProvider', () => {
      ventana.dispatchEvent(new CustomEvent('eip6963:announceProvider',
        { detail: { info: { rdns: 'io.metamask' }, provider: metamask } }));
    });
    verdadero(detectarMetaMask(ventana) === metamask, 'anunciado');
  });
});

grupo('Red y lecturas', () => {
  prueba('obtenerRed reconoce Sepolia y otras redes', async () => {
    igual(await adaptador(proveedorSimulado()).obtenerRed(), { chainId: 11155111, nombre: 'Sepolia', esCorrecta: true });
    igual((await adaptador(proveedorSimulado({ chainId: '0x1' })).obtenerRed()).esCorrecta, false);
  });

  prueba('cambiarRed pide wallet_switchEthereumChain con 0xaa36a7', async () => {
    const p = proveedorSimulado({ chainId: '0x1' });
    await adaptador(p).cambiarRed();
    igual(p.llamadas.at(-1), { method: 'wallet_switchEthereumChain', params: [{ chainId: SEPOLIA }] });
  });

  prueba('Sepolia no añadida (4902, directo o envuelto)', async () => {
    const p = proveedorSimulado({ chainId: '0x1' });
    p.fallos.wallet_switchEthereumChain = errorRpc(4902);
    await falla(adaptador(p).cambiarRed(), 'SEPOLIA_NO_ANADIDA');
    p.fallos.wallet_switchEthereumChain = Object.assign(errorRpc(-32603), { data: { originalError: { code: 4902 } } });
    await falla(adaptador(p).cambiarRed(), 'SEPOLIA_NO_ANADIDA');
  });

  prueba('saldo de ETH y hora del último bloque en Sepolia', async () => {
    const api = adaptador(proveedorSimulado({ autorizado: true }));
    igual(await api.obtenerSaldoEth(), 10n ** 18n);
    igual(await api.obtenerSaldoEth(OTRA), 10n ** 18n);
    igual(await api.obtenerTiempo(), HORA);
  });

  prueba('red incorrecta: saldo y hora fallan sin consultar la cadena', async () => {
    const p = proveedorSimulado({ chainId: '0x1', autorizado: true });
    const api = adaptador(p);
    await falla(api.obtenerSaldoEth(), 'RED_INCORRECTA');
    await falla(api.obtenerTiempo(), 'RED_INCORRECTA');
    verdadero(!p.llamadas.some((l) => l.method.startsWith('eth_get')), 'no lee la cadena');
  });

  prueba('dirección mal formada: FORMATO_INVALIDO', async () => {
    await falla(adaptador(proveedorSimulado()).obtenerSaldoEth('0x123'), 'FORMATO_INVALIDO');
  });

  prueba('sin direcciones desplegadas: NO_IMPLEMENTADO identifica el contrato faltante', async () => {
    for (const proveedor of [null, proveedorSimulado(), proveedorSimulado({ autorizado: true })]) {
      const api = adaptador(proveedor);
      /** @type {[() => Promise<unknown>, string][]} */
      const casos = [
        [() => api.obtenerSaldoToken(), 'token'],
        [() => api.estadoFaucet(), 'token'],
        [() => api.solicitarFaucet(), 'token'],
        [() => api.obtenerAllowance(), 'hitoFund'],
        [() => api.autorizarTokens(1n), 'hitoFund'],
        [() => api.listarProyectos(), 'hitoFund'],
        [() => api.misProyectos(), 'hitoFund'],
        [() => api.obtenerRol(1), 'hitoFund'],
        [() => api.reembolsoDisponible(1), 'hitoFund'],
        [() => api.obtenerHistorial(), 'hitoFund'],
        [() => api.depositar(1, 1n), 'hitoFund'],
      ];
      for (const [accion, contrato] of casos) {
        const error = await falla(accion, 'NO_IMPLEMENTADO');
        igual(error.detalle, `Falta la dirección desplegada de ${contrato} en Sepolia (frontend/config/contratos.js).`);
      }
      if (proveedor) igual(proveedor.llamadas.length, 0, 'no consulta la billetera si falta una dirección');
    }
  });
});

grupo('Avisos', () => {
  prueba('cambios de cuenta y red, sin repetir y con baja', async () => {
    const p = proveedorSimulado();
    const api = adaptador(p);
    /** @type {unknown[]} */ const cuentas = [];
    /** @type {unknown[]} */ const redes = [];
    const dejar = api.escuchar('cuenta', (c) => cuentas.push(c));
    api.escuchar('red', (r) => redes.push(r));
    await api.conectar();
    p.emitir('accountsChanged', [CUENTA]); // ya avisada
    p.emitir('accountsChanged', [OTRA]);
    p.emitir('accountsChanged', []);
    p.emitir('chainChanged', '0x1');
    igual(cuentas, [CUENTA_MIN, OTRA, null]);
    igual(redes, [1]);
    igual([p.cuantos('accountsChanged'), p.cuantos('chainChanged')], [1, 1]);
    dejar();
    p.emitir('accountsChanged', [CUENTA]);
    igual(cuentas.length, 3);
  });

  prueba('tras desconectar, un cambio de cuenta en MetaMask no reconecta', async () => {
    const p = proveedorSimulado();
    const api = adaptador(p);
    /** @type {unknown[]} */ const cuentas = [];
    api.escuchar('cuenta', (c) => cuentas.push(c));
    await api.conectar();
    await api.desconectar();
    p.emitir('accountsChanged', [OTRA]);
    igual(cuentas, [CUENTA_MIN, null]);
  });

  prueba('escuchar valida el tipo y acepta datos', async () => {
    const api = adaptador(proveedorSimulado());
    api.escuchar('datos', () => {})();
    await falla(() => api.escuchar(/** @type {any} */ ('otro'), () => {}), 'FORMATO_INVALIDO');
  });
});

ejecutar();

// @ts-check
/**
 * HitoFund · adaptador BLOCKCHAIN (ethers.js v6 + MetaMask + Sepolia).
 *
 * Reutiliza `detectarMetaMask` / `errorDeBilletera` (shared/wallet/billetera.js),
 * `cargarEthers` (shared/blockchain/ethers.js) y la configuración centralizada
 * `CONTRATOS_SEPOLIA` / `ABI_*` (config/contratos.js).
 *
 * Nota: Si `CONTRATOS_SEPOLIA.hitoFund` o `CONTRATOS_SEPOLIA.token` están vacíos
 * (pendiente despliegue en Sepolia), las operaciones de contrato informan claramente
 * que faltan las direcciones desplegadas y nunca simulan transacciones exitosas.
 *
 * @module shared/blockchain/adaptador-blockchain
 */

import {
  RED_ESPERADA,
  TOKEN,
  CATEGORIAS,
  ESTADOS_PROYECTO,
  ESTADOS_HITO,
  MAX_HITOS,
  HASH_CERO,
  EVENTOS,
} from '../api/contrato.js';
import { errorPropio, errorDesdeMotivo, HitoFundError } from '../api/errores.js';
import { normalizarDireccion, normalizarHash, mismaDireccion, esDireccionValida, esHashValido } from '../api/formato.js';
import { detectarMetaMask, errorDeBilletera } from '../wallet/billetera.js';
import { cargarEthers } from './ethers.js';
import { CONTRATOS_SEPOLIA, ABI_HITOFUND, ABI_TOKEN } from '../../config/contratos.js';

/** Recuerda que el usuario pulsó "desconectar" (MetaMask sigue autorizando el sitio). */
export const CLAVE_DESCONECTADO = 'hitofund:billetera-desconectada';
const TIPOS_EVENTO = ['cuenta', 'red', 'datos'];
const EXPLORADOR_TX = 'https://sepolia.etherscan.io/tx/';

/**
 * @param {object} [opciones] Solo para pruebas; las pantallas usan los valores por defecto.
 * @param {() => import('../wallet/billetera.js').ProveedorEip1193|null} [opciones.obtenerProveedor]
 * @param {() => Promise<any>} [opciones.ethers]
 * @param {Pick<Storage, 'getItem'|'setItem'|'removeItem'>} [opciones.almacenamiento]
 * @param {{ hitoFund?: string, token?: string, bloqueDespliegue?: number, rpcLectura?: string }} [opciones.contratos]
 * @returns {import('../api/interfaz.js').HitoFundApi}
 */
export function crearAdaptadorBlockchain(opciones = {}) {
  const {
    obtenerProveedor = detectarMetaMask,
    ethers = cargarEthers,
    almacenamiento = globalThis.localStorage,
    contratos = CONTRATOS_SEPOLIA,
  } = opciones;

  /** @type {Record<string, Set<Function>>} */
  const oyentes = { cuenta: new Set(), red: new Set(), datos: new Set() };
  /** Última cuenta avisada, para no repetir el aviso. @type {string|null|undefined} */
  let ultimaCuenta;
  let suscrito = false;
  /** @type {WeakMap<object, any>} */
  const proveedoresBilletera = new WeakMap();
  /** @type {Map<string, any>} */
  const proveedoresRpc = new Map();
  /** @type {WeakMap<object, Map<string, Promise<void>>>} */
  const verificaciones = new WeakMap();

  const desconectadoLocal = () => almacenamiento?.getItem?.(CLAVE_DESCONECTADO) === '1';

  /** @param {'cuenta'|'red'|'datos'} tipo @param {unknown} valor */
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

  /** @param {'hitoFund'|'token'} cual */
  function exigirDireccionContrato(cual) {
    const dir = contratos?.[cual];
    if (!dir) {
      throw errorPropio(
        'NO_IMPLEMENTADO',
        `Falta la dirección desplegada de ${cual} en Sepolia (frontend/config/contratos.js).`
      );
    }
    return normalizarDireccion(dir);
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

  async function resolverCuenta(direccion) {
    if (direccion !== undefined && direccion !== null) {
      return normalizarDireccion(direccion);
    }
    exigirProveedor();
    const cuenta = await cuentaConectada();
    if (!cuenta) throw errorPropio('BILLETERA_NO_CONECTADA');
    return cuenta;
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
      return await lectura(new BrowserProvider(eip1193, 'any'));
    } catch (error) {
      throw traducirError(error);
    }
  }

  /**
   * Obtiene un provider de lectura en Sepolia: BrowserProvider si MetaMask está en Sepolia,
   * o JsonRpcProvider público si MetaMask no está conectado o está ausente.
   */
  async function providerLectura() {
    const e = await ethers();
    const eip1193 = obtenerProveedor();
    if (eip1193) {
      const cid = Number(await eip1193.request({ method: 'eth_chainId' }));
      if (cid === RED_ESPERADA.chainId) {
        return providerBilletera(e.BrowserProvider, eip1193);
      }
      if (!contratos?.rpcLectura) throw errorPropio('RED_INCORRECTA');
    }
    if (!contratos?.rpcLectura) throw errorPropio('SIN_BILLETERA');
    const rpc = contratos.rpcLectura;
    if (!proveedoresRpc.has(rpc)) {
      proveedoresRpc.set(rpc, new e.JsonRpcProvider(rpc, RED_ESPERADA.chainId));
    }
    return proveedoresRpc.get(rpc);
  }

  /** @param {any} BrowserProvider @param {object} eip1193 */
  function providerBilletera(BrowserProvider, eip1193) {
    if (!proveedoresBilletera.has(eip1193)) {
      proveedoresBilletera.set(eip1193, new BrowserProvider(eip1193, RED_ESPERADA.chainId));
    }
    return proveedoresBilletera.get(eip1193);
  }

  /**
   * Comparte la comprobación en curso y conserva únicamente las exitosas.
   * @param {object} provider @param {string} clave @param {() => Promise<void>} verificar
   */
  function validarUnaVez(provider, clave, verificar) {
    if (!verificaciones.has(provider)) verificaciones.set(provider, new Map());
    const cache = verificaciones.get(provider);
    if (!cache.has(clave)) {
      cache.set(clave, verificar().catch((error) => {
        cache.delete(clave);
        throw error;
      }));
    }
    return cache.get(clave);
  }

  /** @param {string} mensaje @param {unknown} [causa] */
  function errorConfiguracion(mensaje, causa) {
    return new HitoFundError({
      codigo: 'DESCONOCIDO', origen: 'adaptador', mensaje,
      detalle: causa instanceof Error ? causa.message : undefined, causa,
    });
  }

  /** @param {any} provider @param {string} direccion @param {string} nombre */
  async function exigirCodigo(provider, direccion, nombre) {
    const codigo = await provider.getCode(direccion);
    if (typeof codigo !== 'string' || !/^0x(?:[0-9a-fA-F]{2})+$/.test(codigo)) {
      throw errorConfiguracion(`El contrato ${nombre} (${direccion}) no tiene código en Sepolia.`);
    }
  }

  /**
   * Verifica el token y, cuando corresponde, el HitoFund asociado.
   * @param {any} provider @param {string} dirToken @param {string|null} [dirHitoFund]
   */
  async function validarContratos(provider, dirToken, dirHitoFund = null) {
    const { Contract } = await ethers();
    try {
      await validarUnaVez(provider, `token:${dirToken}`, async () => {
        const red = await provider.getNetwork();
        if (Number(red.chainId) !== RED_ESPERADA.chainId) throw errorPropio('RED_INCORRECTA');
        await exigirCodigo(provider, dirToken, 'token');
        const token = new Contract(dirToken, ABI_TOKEN, provider);
        const [decimales, simbolo] = await Promise.all([token.decimals(), token.symbol()]);
        if (Number(decimales) !== TOKEN.decimales) {
          throw errorConfiguracion(`El token configurado debe tener ${TOKEN.decimales} decimales.`);
        }
        if (simbolo !== TOKEN.simbolo) {
          throw errorConfiguracion(`El símbolo del token configurado debe ser ${TOKEN.simbolo}.`);
        }
      });
      if (dirHitoFund) {
        await validarUnaVez(provider, `hitoFund:${dirHitoFund}:${dirToken}`, async () => {
          await exigirCodigo(provider, dirHitoFund, 'HitoFund');
          const hitoFund = new Contract(dirHitoFund, ABI_HITOFUND, provider);
          const tokenVinculado = await hitoFund.token();
          if (!esDireccionValida(tokenVinculado) || !mismaDireccion(tokenVinculado, dirToken)) {
            throw errorConfiguracion('HitoFund.token() no coincide con el token configurado en Sepolia.');
          }
        });
      }
    } catch (error) {
      if (error instanceof HitoFundError) throw error;
      throw errorConfiguracion('No se pudo verificar la configuración de contratos en Sepolia.', error);
    }
  }

  /** @param {'hitoFund'|'token'} cual @param {boolean} [requiereHitoFund] */
  async function contratoLectura(cual, requiereHitoFund = cual === 'hitoFund') {
    const dirHitoFund = requiereHitoFund ? exigirDireccionContrato('hitoFund') : null;
    const dirToken = exigirDireccionContrato('token');
    const dir = cual === 'hitoFund' ? dirHitoFund : dirToken;
    const { Contract } = await ethers();
    const abi = cual === 'hitoFund' ? ABI_HITOFUND : ABI_TOKEN;
    const prov = await providerLectura();
    await validarContratos(prov, dirToken, dirHitoFund);
    return { contract: new Contract(dir, abi, prov), provider: prov };
  }

  /** @param {'hitoFund'|'token'} cual @param {boolean} [requiereHitoFund] @param {string} [cuentaEsperada] */
  async function contratoEscritura(cual, requiereHitoFund = cual === 'hitoFund', cuentaEsperada) {
    const dirHitoFund = requiereHitoFund ? exigirDireccionContrato('hitoFund') : null;
    const dirToken = exigirDireccionContrato('token');
    const dir = cual === 'hitoFund' ? dirHitoFund : dirToken;
    const eip1193 = exigirProveedor();
    if (await chainIdActual() !== RED_ESPERADA.chainId) throw errorPropio('RED_INCORRECTA');
    const cuenta = cuentaEsperada ? normalizarDireccion(cuentaEsperada) : await cuentaConectada();
    if (!cuenta) throw errorPropio('BILLETERA_NO_CONECTADA');
    const { BrowserProvider, Contract } = await ethers();
    const provider = providerBilletera(BrowserProvider, eip1193);
    await validarContratos(provider, dirToken, dirHitoFund);
    const activa = await cuentaConectada();
    if (!activa || !mismaDireccion(activa, cuenta)) {
      throw errorPropio('BILLETERA_NO_CONECTADA', 'La cuenta conectada cambió durante la operación.');
    }
    const signer = await provider.getSigner(cuenta);
    const signerAddr = normalizarDireccion(await signer.getAddress());
    if (!mismaDireccion(signerAddr, cuenta)) {
      throw errorPropio('BILLETERA_NO_CONECTADA', 'El Signer no coincide con la cuenta conectada.');
    }
    const abi = cual === 'hitoFund' ? ABI_HITOFUND : ABI_TOKEN;
    return { contract: new Contract(dir, abi, signer), provider, signer, cuenta };
  }

  /** @param {unknown} error */
  function traducirError(error) {
    if (error instanceof HitoFundError) return error;
    const e = /** @type {any} */ (error);
    const codigo = e?.data?.originalError?.code ?? e?.info?.error?.code ?? e?.error?.code ?? e?.code;
    if (codigo === 4001 || codigo === 'ACTION_REJECTED' || codigo === 4902 || codigo === -32002) {
      return errorDeBilletera(error);
    }
    const motivo = e?.reason ?? e?.revert?.args?.[0];
    if (typeof motivo === 'string' && motivo.length > 0) {
      return errorDesdeMotivo(motivo, error);
    }
    return errorDeBilletera(error);
  }

  /** @param {any} logParsed @param {string} contratoNombre @param {number} bloque @param {number} timestamp @param {string} hashTx */
  function normalizarEvento(logParsed, contratoNombre, bloque, timestamp, hashTx) {
    const nombre = logParsed.name;
    const campos = EVENTOS[/** @type {'HitoFund'|'HitoFundToken'} */ (contratoNombre)]?.[nombre] || [];
    /** @type {Record<string, any>} */
    const datos = {};
    campos.forEach((campo, idx) => {
      let val = logParsed.args?.[campo] ?? logParsed.args?.[idx];
      if (campo === 'categoria' && typeof val !== 'string') {
        val = CATEGORIAS[Number(val)] ?? 'Empresarial';
      } else if (typeof val === 'bigint') {
        const esEnteroPequeno = ['id', 'indiceHito', 'intento'].includes(campo);
        val = esEnteroPequeno ? Number(val) : val;
      } else if (typeof val === 'string' && /^0x[0-9a-fA-F]{40}$/.test(val)) {
        val = val.toLowerCase();
      } else if (typeof val === 'string' && /^0x[0-9a-fA-F]{64}$/.test(val)) {
        val = val.toLowerCase();
      }
      datos[campo] = val;
    });
    const idProyecto = contratoNombre === 'HitoFund' && datos.id !== undefined ? Number(datos.id) : null;
    return { contrato: /** @type {'HitoFund'|'HitoFundToken'} */ (contratoNombre), nombre, idProyecto, datos, bloque, timestamp, hashTx };
  }

  /**
   * Ejecuta una transacción con Signer, avisa `alEnviar(hash)`, espera `tx.wait()` y parsea eventos.
   * @param {() => Promise<any>} enviarFn
   * @param {'HitoFund'|'HitoFundToken'} contratoNombre
   * @param {import('../api/interfaz.js').OpcionesTx} [opcionesTx]
   */
  async function ejecutarTx(enviarFn, contratoNombre, opcionesTx) {
    try {
      const direccionEmisora = exigirDireccionContrato(contratoNombre === 'HitoFund' ? 'hitoFund' : 'token');
      const { Interface } = await ethers();
      const iface = new Interface(contratoNombre === 'HitoFund' ? ABI_HITOFUND : ABI_TOKEN);
      const tx = await enviarFn();
      if (typeof opcionesTx?.alEnviar === 'function') {
        opcionesTx.alEnviar(tx.hash);
      }
      const receipt = await tx.wait();
      if (!receipt || receipt.status !== 1) {
        throw errorPropio('DESCONOCIDO', 'La transacción fue revertida en la blockchain.');
      }
      const prov = await providerLectura();
      let timestamp = Math.floor(Date.now() / 1000);
      try {
        const bloque = await prov.getBlock(receipt.blockNumber);
        if (bloque?.timestamp) timestamp = Number(bloque.timestamp);
      } catch {
        // Fallback si el RPC tarda en indexar el bloque recién minado
      }
      /** @type {import('../api/interfaz.js').Evento[]} */
      const eventos = [];
      for (const log of receipt.logs || []) {
        if (!esDireccionValida(log?.address) || !mismaDireccion(log.address, direccionEmisora)) continue;
        try {
          const parsed = iface.parseLog(log);
          if (parsed && EVENTOS[contratoNombre]?.[parsed.name]) {
            eventos.push(normalizarEvento(parsed, contratoNombre, Number(receipt.blockNumber), timestamp, receipt.hash));
          }
        } catch {
          // Log malformado o no decodificable
        }
      }
      const resultado = {
        hash: receipt.hash,
        simulado: false,
        bloque: Number(receipt.blockNumber),
        timestamp,
        eventos,
        enlaceExplorador: `${EXPLORADOR_TX}${receipt.hash}`,
      };
      notificar('datos', resultado);
      return resultado;
    } catch (error) {
      throw traducirError(error);
    }
  }

  /** @param {any} p */
  function mapearProyecto(p) {
    return {
      id: Number(p.id),
      ejecutor: normalizarDireccion(p.ejecutor),
      verificador: normalizarDireccion(p.verificador),
      titulo: p.titulo,
      categoria: CATEGORIAS[Number(p.categoria)] ?? 'Empresarial',
      meta: BigInt(p.meta),
      recaudado: BigInt(p.recaudado),
      pagado: BigInt(p.pagado),
      fechaLimiteAceptacion: Number(p.fechaLimiteAceptacion),
      fechaLimiteFinanciacion: Number(p.fechaLimiteFinanciacion),
      plazoRevision: Number(p.plazoRevision),
      metadatosURI: p.metadatosURI,
      metadatosHash: String(p.metadatosHash || HASH_CERO).toLowerCase(),
      estado: ESTADOS_PROYECTO[Number(p.estado)] ?? 'EsperandoVerificador',
      hitoActual: Number(p.hitoActual),
      cantidadHitos: Number(p.cantidadHitos),
      saldoReembolsable: BigInt(p.saldoReembolsable),
      totalReembolsado: BigInt(p.totalReembolsado),
      creadoEn: Number(p.creadoEn),
    };
  }

  /** @param {any} h @param {number} indice */
  function mapearHito(h, indice) {
    return {
      indice,
      entregable: h.entregable,
      monto: BigInt(h.monto),
      fechaLimite: Number(h.fechaLimite),
      estado: ESTADOS_HITO[Number(h.estado)] ?? 'Pendiente',
      evidenciaURI: h.evidenciaURI,
      evidenciaHash: String(h.evidenciaHash || HASH_CERO).toLowerCase(),
      fechaEnvio: Number(h.fechaEnvio),
      motivoRechazo: h.motivoRechazo,
      intentos: Number(h.intentos),
    };
  }

  /** @type {import('../api/interfaz.js').HitoFundApi} */
  const api = {
    modo: 'blockchain',
    simulacion: null,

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

    async obtenerSaldoEth(direccion) {
      const cuenta = await resolverCuenta(direccion);
      return leerEnSepolia((p) => p.getBalance(cuenta));
    },

    async obtenerTiempo() {
      return leerEnSepolia(async (p) => Number((await p.getBlock('latest')).timestamp));
    },

    escuchar(tipo, fn) {
      if (!TIPOS_EVENTO.includes(tipo)) {
        throw errorPropio('FORMATO_INVALIDO', `tipo debe ser uno de: ${TIPOS_EVENTO.join(', ')}`);
      }
      if (typeof fn !== 'function') throw errorPropio('FORMATO_INVALIDO', 'fn debe ser una función');
      suscribir();
      oyentes[tipo].add(fn);
      return () => { oyentes[tipo].delete(fn); };
    },

    // — Token htPEN —
    async obtenerSaldoToken(direccion) {
      try {
        exigirDireccionContrato('token');
        const cuenta = await resolverCuenta(direccion);
        const { contract } = await contratoLectura('token');
        return BigInt(await contract.balanceOf(cuenta));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async obtenerAllowance(direccion) {
      try {
        const hitoFundDir = exigirDireccionContrato('hitoFund');
        exigirDireccionContrato('token');
        const cuenta = await resolverCuenta(direccion);
        const { contract } = await contratoLectura('token', true);
        return BigInt(await contract.allowance(cuenta, hitoFundDir));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async autorizarTokens(monto, opcionesTx) {
      if (typeof monto !== 'bigint') throw errorPropio('FORMATO_INVALIDO', 'monto debe ser bigint');
      const hitoFundDir = exigirDireccionContrato('hitoFund');
      const { contract } = await contratoEscritura('token', true);
      return ejecutarTx(() => contract.approve(hitoFundDir, monto), 'HitoFundToken', opcionesTx);
    },

    async solicitarFaucet(opcionesTx) {
      const { contract } = await contratoEscritura('token');
      return ejecutarTx(() => contract.faucet(), 'HitoFundToken', opcionesTx);
    },

    async estadoFaucet(direccion) {
      try {
        exigirDireccionContrato('token');
        const cuenta = await resolverCuenta(direccion);
        const { contract } = await contratoLectura('token');
        const [puedeUsar, proximo, cantidad] = await Promise.all([
          contract.puedeUsarFaucet(cuenta),
          contract.proximoFaucet(cuenta),
          contract.CANTIDAD_FAUCET(),
        ]);
        return { puedeUsar: Boolean(puedeUsar), proximo: Number(proximo), cantidad: BigInt(cantidad) };
      } catch (error) {
        throw traducirError(error);
      }
    },

    // — Lecturas de HitoFund —
    async obtenerProyecto(id) {
      try {
        const { contract } = await contratoLectura('hitoFund');
        return mapearProyecto(await contract.obtenerProyecto(BigInt(id)));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async obtenerHitos(id) {
      try {
        const { contract } = await contratoLectura('hitoFund');
        const lista = await contract.obtenerHitos(BigInt(id));
        return Array.from(lista).map((h, i) => mapearHito(h, i));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async listarProyectos(filtro = {}) {
      try {
        const { contract } = await contratoLectura('hitoFund');
        const total = Number(await contract.totalProyectos());
        const concurrencia = Math.max(1, Number(contratos?.concurrenciaRpc || 5));
        const proyectos = [];
        for (let inicio = 1; inicio <= total; inicio += concurrencia) {
          const fin = Math.min(total, inicio + concurrencia - 1);
          const ids = [];
          for (let id = inicio; id <= fin; id++) ids.push(id);
          const lote = await Promise.all(ids.map((id) => contract.obtenerProyecto(BigInt(id)).then(mapearProyecto)));
          for (const p of lote) {
            if (filtro.estado && p.estado !== filtro.estado) continue;
            if (filtro.categoria && p.categoria !== filtro.categoria) continue;
            proyectos.push(p);
          }
        }
        return proyectos;
      } catch (error) {
        throw traducirError(error);
      }
    },

    async misProyectos(direccion) {
      try {
        exigirDireccionContrato('hitoFund');
        const cuenta = await resolverCuenta(direccion);
        const { contract } = await contratoLectura('hitoFund');
        const todos = await api.listarProyectos();
        /** @type {import('../api/interfaz.js').MisProyectos} */
        const res = { comoEjecutor: [], comoVerificador: [], comoAportante: [] };
        for (const p of todos) {
          if (mismaDireccion(p.ejecutor, cuenta)) {
            res.comoEjecutor.push(p);
          } else if (mismaDireccion(p.verificador, cuenta)) {
            res.comoVerificador.push(p);
          } else {
            const aporte = BigInt(await contract.aportes(BigInt(p.id), cuenta));
            if (aporte > 0n) res.comoAportante.push(p);
          }
        }
        return res;
      } catch (error) {
        throw traducirError(error);
      }
    },

    async obtenerRol(id, direccion) {
      try {
        exigirDireccionContrato('hitoFund');
        const cuenta = direccion ? normalizarDireccion(direccion) : await cuentaConectada();
        if (!cuenta) return 'visitante';
        const { contract } = await contratoLectura('hitoFund');
        const p = mapearProyecto(await contract.obtenerProyecto(BigInt(id)));
        if (mismaDireccion(p.ejecutor, cuenta)) return 'ejecutor';
        if (mismaDireccion(p.verificador, cuenta)) return 'verificador';
        const aporte = BigInt(await contract.aportes(BigInt(id), cuenta));
        return aporte > 0n ? 'aportante' : 'visitante';
      } catch (error) {
        throw traducirError(error);
      }
    },

    async obtenerAportes(id) {
      try {
        const { contract } = await contratoLectura('hitoFund');
        const lista = await contract.obtenerAportantes(BigInt(id));
        return Promise.all(
          Array.from(lista).map(async (dir) => {
            const addr = normalizarDireccion(dir);
            const [monto, reimb] = await Promise.all([
              contract.aportes(BigInt(id), addr),
              contract.reembolsado(BigInt(id), addr),
            ]);
            return { direccion: addr, monto: BigInt(monto), reembolsado: Boolean(reimb) };
          })
        );
      } catch (error) {
        throw traducirError(error);
      }
    },

    async reembolsoDisponible(id, direccion) {
      try {
        exigirDireccionContrato('hitoFund');
        const cuenta = await resolverCuenta(direccion);
        const { contract } = await contratoLectura('hitoFund');
        return BigInt(await contract.reembolsoDisponible(BigInt(id), cuenta));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async hayVencimiento(id) {
      try {
        const { contract } = await contratoLectura('hitoFund');
        return Boolean(await contract.hayVencimiento(BigInt(id)));
      } catch (error) {
        throw traducirError(error);
      }
    },

    async obtenerHistorial(filtro = {}) {
      try {
        exigirDireccionContrato('hitoFund');
        exigirDireccionContrato('token');
        const { contract: hitoFundContract, provider } = await contratoLectura('hitoFund');
        const { contract: tokenContract } = await contratoLectura('token');
        const desde = Number(contratos?.bloqueDespliegue || 0);
        const paso = Math.max(1, Number(contratos?.maxRangoBloques || 10000));
        const ultimoBloque = Number(await provider.getBlockNumber());

        const bloquesCache = new Map();
        const vistos = new Set();
        /** @type {Array<{ ev: import('../api/interfaz.js').Evento, indiceLog: number, txIndex: number }>} */
        const recolectados = [];

        const agregarLogs = async (logs, contratoNombre) => {
          for (let i = 0; i < logs.length; i++) {
            const log = logs[i];
            const nombre = log?.fragment?.name;
            if (!nombre || !EVENTOS[contratoNombre]?.[nombre]) continue;
            const indiceLog = Number(log.index ?? log.logIndex ?? i);
            const txIndex = Number(log.transactionIndex ?? 0);
            const clave = `${String(log.transactionHash).toLowerCase()}:${indiceLog}:${nombre}`;
            if (vistos.has(clave)) continue;
            vistos.add(clave);

            let ts = bloquesCache.get(log.blockNumber);
            if (ts === undefined) {
              try {
                const b = await provider.getBlock(log.blockNumber);
                ts = Number(b?.timestamp || 0);
              } catch {
                ts = 0;
              }
              bloquesCache.set(log.blockNumber, ts);
            }

            const ev = normalizarEvento(
              { name: nombre, args: log.args },
              contratoNombre,
              Number(log.blockNumber),
              ts,
              log.transactionHash
            );
            if (filtro.idProyecto !== undefined && ev.idProyecto !== filtro.idProyecto) continue;
            if (filtro.cuenta) {
              const c = normalizarDireccion(filtro.cuenta);
              const coincide = Object.values(ev.datos).some((v) => typeof v === 'string' && v.toLowerCase() === c);
              if (!coincide) continue;
            }
            recolectados.push({ ev, indiceLog, txIndex });
          }
        };

        for (let bInicio = desde; bInicio <= ultimoBloque; bInicio += paso) {
          const bFin = Math.min(ultimoBloque, bInicio + paso - 1);
          const [logsHitoFund, logsApproval, logsFaucet] = await Promise.all([
            hitoFundContract.queryFilter('*', bInicio, bFin),
            tokenContract.queryFilter('Approval', bInicio, bFin),
            tokenContract.queryFilter('FaucetUsado', bInicio, bFin),
          ]);
          await agregarLogs(logsHitoFund, 'HitoFund');
          await agregarLogs([...logsApproval, ...logsFaucet], 'HitoFundToken');
        }

        recolectados.sort((a, b) => {
          if (a.ev.bloque !== b.ev.bloque) return a.ev.bloque - b.ev.bloque;
          if (a.txIndex !== b.txIndex) return a.txIndex - b.txIndex;
          return a.indiceLog - b.indiceLog;
        });

        return recolectados.map((item) => item.ev);
      } catch (error) {
        throw traducirError(error);
      }
    },

    /**
     * Consulta de solo lectura del estado/recibo de una transacción por su hash.
     * Nunca envía transacciones ni solicita firma de MetaMask.
     * @param {string} hashTx
     */
    async obtenerEstadoTransaccion(hashTx) {
      const hashNorm = normalizarHash(hashTx);
      const eip1193 = obtenerProveedor();
      if (eip1193) {
        const cid = await chainIdActual();
        if (cid !== RED_ESPERADA.chainId) {
          throw errorPropio('RED_INCORRECTA');
        }
      }
      try {
        const { Interface } = await ethers();
        const prov = await providerLectura();
        const receipt = await prov.getTransactionReceipt(hashNorm);
        if (receipt) {
          const hashReciboRaw = receipt.hash ?? receipt.transactionHash;
          if (!esHashValido(hashReciboRaw) || normalizarHash(hashReciboRaw) !== hashNorm) {
            return {
              estado: 'desconocida',
              status: null,
              bloque: null,
              idProyecto: null,
              hash: hashNorm,
              inconsistenciaRecibo: true,
            };
          }

          if (Number(receipt.status) === 1) {
            let idProyecto = null;
            const dirContratoRaw = contratos?.hitoFund;
            const dirHitoFund = esDireccionValida(dirContratoRaw) ? normalizarDireccion(dirContratoRaw) : null;

            if (dirHitoFund) {
              await validarContratos(prov, exigirDireccionContrato('token'), dirHitoFund);
              const iface = new Interface(ABI_HITOFUND);
              for (const log of receipt.logs || []) {
                if (!log || !esDireccionValida(log.address) || !mismaDireccion(log.address, dirHitoFund)) {
                  continue;
                }
                try {
                  const parsed = iface.parseLog(log);
                  if (parsed?.name === 'ProyectoCreado') {
                    const idExtraido = Number(parsed.args?.id ?? parsed.args?.[0]);
                    if (Number.isInteger(idExtraido) && idExtraido > 0) {
                      idProyecto = idExtraido;
                      break;
                    }
                  }
                } catch {
                  // Log malformado o no decodificable
                }
              }
            }

            if (idProyecto === null) {
              return {
                estado: 'confirmada_sin_evento',
                status: 1,
                bloque: Number(receipt.blockNumber),
                idProyecto: null,
                hash: hashNorm,
              };
            }

            return {
              estado: 'confirmada',
              status: 1,
              bloque: Number(receipt.blockNumber),
              idProyecto,
              hash: hashNorm,
            };
          }
          return {
            estado: 'revertida',
            status: 0,
            bloque: Number(receipt.blockNumber),
            idProyecto: null,
            hash: hashNorm,
          };
        }

        const tx = await prov.getTransaction(hashNorm);
        if (tx) {
          return { estado: 'pendiente', status: null, bloque: null, idProyecto: null, hash: hashNorm };
        }
        return { estado: 'desconocida', status: null, bloque: null, idProyecto: null, hash: hashNorm };
      } catch (error) {
        throw traducirError(error);
      }
    },

    // — Escrituras de HitoFund —
    async crearProyecto(datos, hitos, opcionesTx) {
      exigirDireccionContrato('hitoFund');
      if (!datos || typeof datos !== 'object') {
        throw errorPropio('FORMATO_INVALIDO', 'datos del proyecto es obligatorio');
      }
      const catIdx = CATEGORIAS.indexOf(datos.categoria);
      if (catIdx < 0) throw errorPropio('FORMATO_INVALIDO', `Categoría inválida: ${datos.categoria}`);
      if (typeof datos.meta !== 'bigint' || datos.meta <= 0n) {
        throw errorPropio('FORMATO_INVALIDO', 'meta debe ser bigint positivo');
      }
      if (!Array.isArray(hitos) || hitos.length < 1 || hitos.length > MAX_HITOS) {
        throw errorPropio('FORMATO_INVALIDO', `hitos debe ser un arreglo de 1 a ${MAX_HITOS} elementos`);
      }
      if (
        !Number.isInteger(datos.fechaLimiteAceptacion) ||
        !Number.isInteger(datos.fechaLimiteFinanciacion) ||
        !Number.isInteger(datos.plazoRevision) ||
        datos.plazoRevision <= 0
      ) {
        throw errorPropio('FORMATO_INVALIDO', 'Las fechas y el plazo de revisión deben ser enteros positivos');
      }

      const entregables = hitos.map((h, i) => {
        if (!h || typeof h.entregable !== 'string' || !h.entregable.trim()) {
          throw errorPropio('FORMATO_INVALIDO', `Hito ${i + 1}: entregable inválido`);
        }
        return h.entregable;
      });
      const montos = hitos.map((h, i) => {
        if (typeof h.monto !== 'bigint' || h.monto <= 0n) {
          throw errorPropio('FORMATO_INVALIDO', `Hito ${i + 1}: monto debe ser bigint positivo`);
        }
        return h.monto;
      });
      const fechas = hitos.map((h, i) => {
        if (!Number.isInteger(h.fechaLimite) || h.fechaLimite <= 0) {
          throw errorPropio('FORMATO_INVALIDO', `Hito ${i + 1}: fechaLimite debe ser entero positivo`);
        }
        return BigInt(h.fechaLimite);
      });

      const tupla = {
        titulo: datos.titulo,
        categoria: catIdx,
        verificador: normalizarDireccion(datos.verificador),
        meta: datos.meta,
        fechaLimiteAceptacion: BigInt(datos.fechaLimiteAceptacion),
        fechaLimiteFinanciacion: BigInt(datos.fechaLimiteFinanciacion),
        plazoRevision: BigInt(datos.plazoRevision),
        metadatosURI: datos.metadatosURI,
        metadatosHash: normalizarHash(datos.metadatosHash),
      };
      const { contract } = await contratoEscritura('hitoFund');
      const res = await ejecutarTx(
        () => contract.crearProyecto(tupla, entregables, montos, fechas),
        'HitoFund',
        opcionesTx
      );
      const evCreado = res.eventos.find((e) => e.nombre === 'ProyectoCreado');
      const id = evCreado?.datos?.id;
      if (!Number.isSafeInteger(id) || id <= 0) {
        throw Object.assign(new HitoFundError({
          codigo: 'DESCONOCIDO',
          origen: 'adaptador',
          mensaje: `La transacción ${res.hash} se confirmó, pero falta un evento ProyectoCreado válido. ` +
            'Verifica el recibo en Etherscan antes de volver a publicar.',
        }), { hash: res.hash });
      }
      return { ...res, id };
    },

    async aceptarVerificador(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.aceptarVerificador(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async rechazarEncargo(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.rechazarEncargo(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async resolverAceptacionVencida(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.resolverAceptacionVencida(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async resolverFinanciacionVencida(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.resolverFinanciacionVencida(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async depositar(id, monto, opcionesTx) {
      if (typeof monto !== 'bigint') throw errorPropio('FORMATO_INVALIDO', 'monto debe ser bigint');
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.depositar(BigInt(id), monto), 'HitoFund', opcionesTx);
    },

    async presentarEvidencia(id, indiceHito, enlace, hash, opcionesTx) {
      const hashNorm = normalizarHash(hash);
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(
        () => contract.presentarEvidencia(BigInt(id), BigInt(indiceHito), enlace, hashNorm),
        'HitoFund',
        opcionesTx
      );
    },

    async aprobarHito(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.aprobarHito(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async rechazarHito(id, motivo, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.rechazarHito(BigInt(id), motivo), 'HitoFund', opcionesTx);
    },

    async cancelar(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      return ejecutarTx(() => contract.cancelar(BigInt(id)), 'HitoFund', opcionesTx);
    },

    async retirarReembolso(id, opcionesTx) {
      const { contract } = await contratoEscritura('hitoFund');
      const res = await ejecutarTx(() => contract.retirarReembolso(BigInt(id)), 'HitoFund', opcionesTx);
      const ev = res.eventos.find((e) => e.nombre === 'ReembolsoRetirado');
      return { ...res, monto: ev?.datos?.monto ?? 0n };
    },
  };

  return api;
}

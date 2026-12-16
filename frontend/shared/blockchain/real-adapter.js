/**
 * Adaptador Blockchain Real de HitoFund (ethers.js v6 + MetaMask + Sepolia).
 *
 * Nota de integración (Módulo 02):
 * Este adaptador implementa las mismas firmas que `MockHitoFundAdapter` para que
 * las pantallas del Módulo 04 funcionen sin reescribir su lógica cuando el
 * Módulo 02 entregue las direcciones desplegadas y el ABI definitivo.
 *
 * Regla obligatoria:
 * - Nunca simular transacciones exitosas cuando se usa el adaptador real.
 * - Siempre esperar `await tx.wait()` antes de devolver éxito.
 */

import { ETHERSCAN_SEPOLIA_BASE } from "../api/constants.js";

export const HITOFUND_ABI_MINIMO = [
    "function totalProyectos() view returns (uint256)",
    "function obtenerProyecto(uint256 id) view returns (tuple(uint256 id, address ejecutor, address verificador, string titulo, uint8 categoria, uint256 meta, uint256 recaudado, uint256 pagado, uint256 fechaLimiteAceptacion, uint256 fechaLimiteFinanciacion, uint256 plazoRevision, string metadatosURI, bytes32 metadatosHash, uint8 estado, uint256 hitoActual, uint256 cantidadHitos, uint256 saldoReembolsable, uint256 totalReembolsado, uint256 creadoEn))",
    "function obtenerHitos(uint256 id) view returns (tuple(string entregable, uint256 monto, uint256 fechaLimite, uint8 estado, string evidenciaURI, bytes32 evidenciaHash, uint256 fechaEnvio, string motivoRechazo, uint256 intentos)[])",
    "function crearProyecto(tuple(string titulo, uint8 categoria, address verificador, uint256 meta, uint256 fechaLimiteAceptacion, uint256 fechaLimiteFinanciacion, uint256 plazoRevision, string metadatosURI, bytes32 metadatosHash) datos, string[] entregables, uint256[] montos, uint256[] fechasLimite) returns (uint256 id)",
    "function presentarEvidencia(uint256 id, uint256 indiceHito, string enlace, bytes32 hash)",
    "function cancelar(uint256 id)",
    "event ProyectoCreado(uint256 indexed id, address indexed ejecutor, address indexed verificador, uint256 meta, uint8 categoria)",
    "event EvidenciaPresentada(uint256 indexed id, uint256 indexed indiceHito, string enlace, bytes32 hash, uint256 intento)"
];

export const TOKEN_ABI_MINIMO = [
    "function balanceOf(address account) view returns (uint256)",
    "function decimals() view returns (uint8)"
];

export class RealHitoFundAdapter {
    /**
     * @param {{ contratoDireccion?: string, tokenDireccion?: string, rpcUrl?: string, ethers?: any }} config
     */
    constructor(config = {}) {
        this.contratoDireccion = config.contratoDireccion || "";
        this.tokenDireccion = config.tokenDireccion || "";
        this.rpcUrl = config.rpcUrl || "";
        this.ethers = config.ethers || (typeof globalThis !== "undefined" ? globalThis.ethers : null);
        this.cuentaActiva = null;
    }

    estaConfigurado() {
        const tieneProveedorLectura = Boolean(
            this.rpcUrl || (typeof globalThis !== "undefined" && globalThis.ethereum)
        );
        return Boolean(
            this.contratoDireccion &&
            this.tokenDireccion &&
            this.ethers &&
            tieneProveedorLectura
        );
    }

    _asegurarConfiguracion(requiereSigner = true) {
        if (!this.ethers) {
            throw new Error("ethers.js v6 no está cargado. Pendiente integración del Módulo 02.");
        }
        if (!this.contratoDireccion || !this.tokenDireccion) {
            throw new Error("Faltan direcciones del contrato HitoFund/Token en Sepolia (pendiente despliegue Módulo 02).");
        }
        if (requiereSigner && (typeof globalThis === "undefined" || !globalThis.ethereum)) {
            throw new Error("MetaMask no detectado. Instala MetaMask o cambia al modo Mock local.");
        }
    }

    _obtenerProviderLectura() {
        this._asegurarConfiguracion(false);
        if (typeof globalThis !== "undefined" && globalThis.ethereum) {
            return new this.ethers.BrowserProvider(globalThis.ethereum);
        }
        if (this.rpcUrl) {
            return new this.ethers.JsonRpcProvider(this.rpcUrl);
        }
        throw new Error("No hay proveedor RPC ni MetaMask disponible para lectura.");
    }

    _normalizarErrorTx(err) {
        if (err && (err.code === "ACTION_REJECTED" || err.code === 4001)) {
            return new Error("Transacción rechazada por el usuario en MetaMask.");
        }
        if (err && err.reason) {
            return new Error(`Contrato rechazó la operación: ${err.reason}`);
        }
        if (err && err.shortMessage) {
            return new Error(err.shortMessage);
        }
        return err instanceof Error ? err : new Error(String(err));
    }

    registrarEventosBilletera({ onAccountsChanged, onChainChanged } = {}) {
        if (typeof globalThis === "undefined" || !globalThis.ethereum || typeof globalThis.ethereum.on !== "function") {
            return;
        }
        globalThis.ethereum.on("accountsChanged", (cuentas) => {
            this.cuentaActiva = Array.isArray(cuentas) && cuentas[0] ? cuentas[0] : null;
            if (typeof onAccountsChanged === "function") onAccountsChanged(this.cuentaActiva);
        });
        globalThis.ethereum.on("chainChanged", (chainId) => {
            if (typeof onChainChanged === "function") onChainChanged(chainId);
        });
    }

    async _obtenerSignerYContrato() {
        this._asegurarConfiguracion(true);
        const provider = new this.ethers.BrowserProvider(globalThis.ethereum);
        const network = await provider.getNetwork();
        if (Number(network.chainId) !== 11155111) {
            throw new Error("Red incorrecta. Cambia MetaMask a Ethereum Sepolia (chainId 11155111).");
        }
        const signer = await provider.getSigner();
        this.cuentaActiva = await signer.getAddress();
        const contrato = new this.ethers.Contract(this.contratoDireccion, HITOFUND_ABI_MINIMO, signer);
        return { provider, signer, contrato };
    }

    async conectarBilletera() {
        if (typeof globalThis === "undefined" || !globalThis.ethereum) {
            throw new Error("MetaMask no está instalado en este navegador.");
        }
        const cuentas = await globalThis.ethereum.request({ method: "eth_requestAccounts" });
        this.cuentaActiva = cuentas[0] || null;
        return this.cuentaActiva;
    }

    async desconectarBilletera() {
        this.cuentaActiva = null;
    }

    obtenerCuentaActiva() {
        return this.cuentaActiva;
    }

    async obtenerSaldo(cuenta = this.cuentaActiva) {
        if (!cuenta) return "0";
        const provider = this._obtenerProviderLectura();
        const token = new this.ethers.Contract(this.tokenDireccion, TOKEN_ABI_MINIMO, provider);
        const bal = await token.balanceOf(cuenta);
        return bal.toString();
    }

    async obtenerRol(id, cuenta = this.cuentaActiva) {
        if (!cuenta) return "Visitante";
        const p = await this.obtenerProyecto(id);
        const c = cuenta.toLowerCase();
        if (p.ejecutor.toLowerCase() === c) return "Ejecutor";
        if (p.verificador.toLowerCase() === c) return "Verificador";
        return "Financiador / Visitante";
    }

    async obtenerProyecto(id) {
        const provider = this._obtenerProviderLectura();
        const contrato = new this.ethers.Contract(this.contratoDireccion, HITOFUND_ABI_MINIMO, provider);
        const p = await contrato.obtenerProyecto(BigInt(id));
        const hitosRaw = await contrato.obtenerHitos(BigInt(id));
        return {
            id: Number(p.id),
            ejecutor: p.ejecutor,
            verificador: p.verificador,
            titulo: p.titulo,
            descripcion: "",
            categoria: Number(p.categoria),
            meta: p.meta.toString(),
            recaudado: p.recaudado.toString(),
            pagado: p.pagado.toString(),
            fechaLimiteAceptacion: Number(p.fechaLimiteAceptacion),
            fechaLimiteFinanciacion: Number(p.fechaLimiteFinanciacion),
            plazoRevision: Number(p.plazoRevision),
            metadatosURI: p.metadatosURI,
            metadatosHash: p.metadatosHash,
            estado: Number(p.estado),
            hitoActual: Number(p.hitoActual),
            cantidadHitos: Number(p.cantidadHitos),
            saldoReembolsable: p.saldoReembolsable.toString(),
            totalReembolsado: p.totalReembolsado.toString(),
            creadoEn: Number(p.creadoEn),
            hitos: hitosRaw.map((h) => ({
                entregable: h.entregable,
                criterioAceptacion: "",
                monto: h.monto.toString(),
                fechaLimite: Number(h.fechaLimite),
                estado: Number(h.estado),
                evidenciaURI: h.evidenciaURI,
                evidenciaHash: h.evidenciaHash,
                fechaEnvio: Number(h.fechaEnvio),
                motivoRechazo: h.motivoRechazo,
                intentos: Number(h.intentos)
            })),
            transacciones: []
        };
    }

    async obtenerProyectos() {
        const provider = this._obtenerProviderLectura();
        const contrato = new this.ethers.Contract(this.contratoDireccion, HITOFUND_ABI_MINIMO, provider);
        const total = Number(await contrato.totalProyectos());
        const lista = [];
        for (let i = total; i >= 1; i--) {
            lista.push(await this.obtenerProyecto(i));
        }
        return lista;
    }

    async obtenerHitos(id) {
        const p = await this.obtenerProyecto(id);
        return p.hitos;
    }

    async crearProyecto(datos) {
        try {
            const { contrato } = await this._obtenerSignerYContrato();
            const tuplaDatos = {
                titulo: datos.titulo,
                categoria: Number(datos.categoria),
                verificador: datos.verificador,
                meta: BigInt(datos.meta),
                fechaLimiteAceptacion: BigInt(datos.fechaLimiteAceptacion),
                fechaLimiteFinanciacion: BigInt(datos.fechaLimiteFinanciacion),
                plazoRevision: BigInt(datos.plazoRevision),
                metadatosURI: datos.metadatosURI,
                metadatosHash: datos.metadatosHash
            };
            const entregables = datos.hitos.map((h) => h.entregable);
            const montos = datos.hitos.map((h) => BigInt(h.monto));
            const fechas = datos.hitos.map((h) => BigInt(h.fechaLimite));

            const tx = await contrato.crearProyecto(tuplaDatos, entregables, montos, fechas);
            const receipt = await tx.wait();
            if (!receipt || receipt.status !== 1) {
                throw new Error("La transacción de creación falló en la blockchain.");
            }

            let idCreado = null;
            for (const log of receipt.logs) {
                try {
                    const parsed = contrato.interface.parseLog(log);
                    if (parsed && parsed.name === "ProyectoCreado") {
                        idCreado = Number(parsed.args.id);
                        break;
                    }
                } catch {
                    // log de otro contrato
                }
            }
            if (idCreado === null) {
                idCreado = Number(await contrato.totalProyectos());
            }

            return {
                id: idCreado,
                txHash: receipt.hash,
                etherscanUrl: `${ETHERSCAN_SEPOLIA_BASE}/tx/${receipt.hash}`,
                proyecto: await this.obtenerProyecto(idCreado)
            };
        } catch (err) {
            throw this._normalizarErrorTx(err);
        }
    }

    async presentarEvidencia(id, indiceHito, enlace, hash) {
        try {
            const { contrato } = await this._obtenerSignerYContrato();
            const tx = await contrato.presentarEvidencia(BigInt(id), BigInt(indiceHito), enlace, hash);
            const receipt = await tx.wait();
            if (!receipt || receipt.status !== 1) {
                throw new Error("La transacción de evidencia falló en la blockchain.");
            }

            let intento = 1;
            for (const log of receipt.logs) {
                try {
                    const parsed = contrato.interface.parseLog(log);
                    if (parsed && parsed.name === "EvidenciaPresentada") {
                        intento = Number(parsed.args.intento);
                        break;
                    }
                } catch {
                    // log de otro contrato
                }
            }

            return {
                id: Number(id),
                indiceHito: Number(indiceHito),
                intento,
                txHash: receipt.hash,
                etherscanUrl: `${ETHERSCAN_SEPOLIA_BASE}/tx/${receipt.hash}`
            };
        } catch (err) {
            throw this._normalizarErrorTx(err);
        }
    }

    async cancelarProyecto(id) {
        try {
            const { contrato } = await this._obtenerSignerYContrato();
            const tx = await contrato.cancelar(BigInt(id));
            const receipt = await tx.wait();
            if (!receipt || receipt.status !== 1) {
                throw new Error("La transacción de cancelación falló en la blockchain.");
            }
            return {
                id: Number(id),
                txHash: receipt.hash,
                etherscanUrl: `${ETHERSCAN_SEPOLIA_BASE}/tx/${receipt.hash}`
            };
        } catch (err) {
            throw this._normalizarErrorTx(err);
        }
    }
}

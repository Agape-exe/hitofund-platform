/**
 * Fachada unificada de acceso a datos y transacciones para HitoFund.
 * Permite alternar entre el adaptador Mock local y el adaptador Blockchain real (Sepolia)
 * sin modificar la lógica de las pantallas HTML.
 */

import { MockHitoFundAdapter } from "../mocks/mock-adapter.js";
import { RealHitoFundAdapter } from "../blockchain/real-adapter.js";

const MODE_KEY = "hitofund_adapter_mode";

class HitoFundAPI {
    constructor() {
        this.mock = new MockHitoFundAdapter();
        this.real = new RealHitoFundAdapter();
        this.modo = this._cargarModo();
    }

    _cargarModo() {
        if (typeof localStorage !== "undefined") {
            const saved = localStorage.getItem(MODE_KEY);
            if (saved === "real" || saved === "mock") return saved;
        }
        return "mock";
    }

    obtenerModo() {
        return this.modo;
    }

    cambiarModo(nuevoModo) {
        if (nuevoModo !== "mock" && nuevoModo !== "real") {
            throw new Error("Modo inválido. Usa 'mock' o 'real'.");
        }
        if (nuevoModo === "real" && !this.real.estaConfigurado()) {
            throw new Error(
                "El adaptador real Sepolia aún no está configurado (requiere MetaMask y direcciones desplegadas del Módulo 02). Se mantiene el modo Mock."
            );
        }
        this.modo = nuevoModo;
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(MODE_KEY, nuevoModo);
        }
        return this.modo;
    }

    _adaptador() {
        return this.modo === "real" ? this.real : this.mock;
    }

    conectarBilletera(dir) {
        return this._adaptador().conectarBilletera(dir);
    }

    desconectarBilletera() {
        return this._adaptador().desconectarBilletera();
    }

    obtenerCuentaActiva() {
        return this._adaptador().obtenerCuentaActiva();
    }

    obtenerSaldo(cuenta) {
        return this._adaptador().obtenerSaldo(cuenta);
    }

    obtenerRol(id, cuenta) {
        return this._adaptador().obtenerRol(id, cuenta);
    }

    obtenerProyectos() {
        return this._adaptador().obtenerProyectos();
    }

    obtenerProyecto(id) {
        return this._adaptador().obtenerProyecto(id);
    }

    obtenerHitos(id) {
        return this._adaptador().obtenerHitos(id);
    }

    crearProyecto(datos) {
        return this._adaptador().crearProyecto(datos);
    }

    presentarEvidencia(id, indiceHito, enlace, hash) {
        return this._adaptador().presentarEvidencia(id, indiceHito, enlace, hash);
    }

    cancelarProyecto(id) {
        return this._adaptador().cancelarProyecto(id);
    }

    reiniciarMock() {
        return this.mock.reiniciarDemo();
    }
}

export const api = new HitoFundAPI();
export { HitoFundAPI };

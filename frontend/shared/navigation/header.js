/**
 * Barra de navegación y billetera compartida para el Módulo 04 (Ejecutor).
 */

import { api } from "../api/hitofund-api.js";
import { CUENTAS_PRUEBA_MOCK } from "../api/constants.js";
import { formatearMontoToken } from "../evidence/money.js";

export function acortarDireccion(dir) {
    if (!dir || dir.length < 10) return dir || "Sin conectar";
    return `${dir.slice(0, 6)}...${dir.slice(-4)}`;
}

/**
 * Renderiza el encabezado y sincroniza eventos de cambio de cuenta.
 * @param {HTMLElement} contenedor
 * @param {{ paginaActiva: 'dashboard'|'create'|'detail'|'evidence', onCambioCuenta?: () => void }} opciones
 */
export async function renderizarHeader(contenedor, opciones = {}) {
    const { paginaActiva = "dashboard", onCambioCuenta } = opciones;
    const modo = api.obtenerModo();
    const cuenta = api.obtenerCuentaActiva();
    const saldo = await api.obtenerSaldo(cuenta);

    const opcionesCuentas = CUENTAS_PRUEBA_MOCK.map((c) => {
        const selected = cuenta && c.direccion.toLowerCase() === cuenta.toLowerCase() ? "selected" : "";
        return `<option value="${c.direccion}" ${selected}>${c.rol} (${acortarDireccion(c.direccion)})</option>`;
    }).join("");

    contenedor.innerHTML = `
        <header class="hf-header">
            <div class="hf-header-inner">
                <a class="hf-brand" href="./index.html">
                    <span class="hf-brand-badge">HF</span>
                    <span>HitoFund · Ejecutor</span>
                </a>
                <nav class="hf-nav" aria-label="Navegación del ejecutor">
                    <a href="./index.html" class="${paginaActiva === "dashboard" ? "active" : ""}">Mis Proyectos</a>
                    <a href="./create-project.html" class="${paginaActiva === "create" ? "active" : ""}">Crear Proyecto</a>
                </nav>
                <div class="hf-wallet-bar">
                    <span class="hf-mode-pill ${modo === "real" ? "hf-mode-real" : "hf-mode-mock"}">
                        ${modo === "real" ? "Sepolia" : "Mock Local"}
                    </span>
                    <select id="hf-account-select" class="hf-wallet-select" aria-label="Cuenta activa de billetera">
                        <option value="" ${!cuenta ? "selected" : ""}>Desconectada (Sin billetera)</option>
                        ${opcionesCuentas}
                    </select>
                    <span class="hf-balance-chip" id="hf-wallet-balance" title="Saldo disponible de prueba">
                        ${formatearMontoToken(saldo)}
                    </span>
                </div>
            </div>
        </header>
    `;

    const select = contenedor.querySelector("#hf-account-select");
    select.addEventListener("change", async (e) => {
        const val = e.target.value;
        if (!val) {
            await api.desconectarBilletera();
        } else {
            await api.conectarBilletera(val);
        }
        const nuevoSaldo = await api.obtenerSaldo(api.obtenerCuentaActiva());
        const balEl = contenedor.querySelector("#hf-wallet-balance");
        if (balEl) balEl.textContent = formatearMontoToken(nuevoSaldo);
        if (typeof onCambioCuenta === "function") {
            onCambioCuenta();
        }
    });
}

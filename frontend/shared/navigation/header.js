/**
 * Barra de navegación y billetera compartida para el Módulo 04 (Ejecutor).
 * Usa solo la interfaz común (frontend/shared/api/index.js).
 */

import { api } from "../api/index.js";
import { formatearMontoToken } from "../evidence/money.js";

export function acortarDireccion(dir) {
    if (!dir || dir.length < 10) return dir || "Sin conectar";
    return `${dir.slice(0, 6)}...${dir.slice(-4)}`;
}

/** Valor de la opción que conecta MetaMask en el modo blockchain. */
const OPCION_METAMASK = "metamask";

/** Suscripciones de la última cabecera dibujada (se cancelan al volver a dibujarla). */
let dejarDeEscuchar = [];

function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function textoSaldo(cuenta) {
    if (!cuenta) return formatearMontoToken(0n);
    try {
        return formatearMontoToken(await api.obtenerSaldoToken());
    } catch {
        // En modo blockchain el token aún no está implementado.
        return "—";
    }
}

async function opcionesCuenta(cuenta) {
    if (api.simulacion) {
        const cuentas = await api.simulacion.listarCuentas();
        return cuentas.map((c) => {
            const selected = cuenta && c.direccion === cuenta ? "selected" : "";
            return `<option value="${escapeHtml(c.direccion)}" ${selected}>${escapeHtml(c.nombre)} (${acortarDireccion(c.direccion)})</option>`;
        }).join("");
    }
    const texto = cuenta ? `MetaMask (${acortarDireccion(cuenta)})` : "Conectar MetaMask";
    return `<option value="${OPCION_METAMASK}" ${cuenta ? "selected" : ""}>${escapeHtml(texto)}</option>`;
}

/**
 * Renderiza el encabezado y sincroniza los cambios de cuenta, de red y de datos.
 * `onCambioCuenta` se llama cuando cambia la cuenta (desde esta barra, el panel de simulación
 * o MetaMask), la red o los datos (una transacción confirmada o el tiempo simulado).
 * @param {HTMLElement} contenedor
 * @param {{ paginaActiva: 'dashboard'|'create'|'detail'|'evidence', onCambioCuenta?: () => void }} opciones
 */
export async function renderizarHeader(contenedor, opciones = {}) {
    const { paginaActiva = "dashboard", onCambioCuenta } = opciones;
    const modoReal = api.modo === "blockchain";
    const cuenta = await api.obtenerCuenta();
    const [saldo, opcionesCuentas] = await Promise.all([textoSaldo(cuenta), opcionesCuenta(cuenta)]);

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
                    <span class="hf-mode-pill ${modoReal ? "hf-mode-real" : "hf-mode-mock"}">
                        ${modoReal ? "Sepolia" : "Mock Local"}
                    </span>
                    <select id="hf-account-select" class="hf-wallet-select" aria-label="Cuenta activa de billetera">
                        <option value="" ${!cuenta ? "selected" : ""}>Desconectada (Sin billetera)</option>
                        ${opcionesCuentas}
                    </select>
                    <span class="hf-balance-chip" id="hf-wallet-balance" title="Saldo disponible de prueba">
                        ${saldo}
                    </span>
                </div>
            </div>
        </header>
    `;

    const avisar = () => {
        if (typeof onCambioCuenta === "function") onCambioCuenta();
    };
    const redibujar = async () => {
        await renderizarHeader(contenedor, opciones);
        avisar();
    };

    const select = contenedor.querySelector("#hf-account-select");
    select.addEventListener("change", async (e) => {
        const val = e.target.value;
        try {
            if (!val) {
                await api.desconectar();
            } else if (val === OPCION_METAMASK) {
                await api.conectar();
            } else {
                await api.simulacion.cambiarCuenta(val);
                await api.conectar();
            }
        } catch (error) {
            window.alert(error.message);
        }
        // Los cambios de cuenta llegan también por api.escuchar('cuenta'); se redibuja igual
        // por si la cuenta no cambió (por ejemplo, si se rechazó la conexión).
        await redibujar();
    });

    for (const dejar of dejarDeEscuchar) dejar();
    dejarDeEscuchar = [
        api.escuchar("cuenta", redibujar),
        api.escuchar("red", redibujar),
        api.escuchar("datos", async () => {
            const balEl = contenedor.querySelector("#hf-wallet-balance");
            if (balEl) balEl.textContent = await textoSaldo(await api.obtenerCuenta());
            avisar();
        })
    ];
}

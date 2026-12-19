/**
 * Barra de navegación y billetera compartida para el Módulo 04 (Ejecutor).
 */

import { api } from "../api/index.js";
import { detectarMetaMask } from "../wallet/billetera.js";
import { SEPOLIA_CHAIN_PARAMS } from "../../config/contratos.js";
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
        // Si el contrato del token aún no está desplegado en Sepolia o la red es incorrecta.
        return "—";
    }
}

async function estadoRedBlockchain() {
    try {
        return await api.obtenerRed();
    } catch (error) {
        return { chainId: 0, nombre: error?.codigo === "SIN_BILLETERA" ? "Sin MetaMask" : "Red desconocida", esCorrecta: false, error };
    }
}

async function cambiarASepoliaConFallback() {
    try {
        await api.cambiarRed();
    } catch (error) {
        if (error?.codigo === "SEPOLIA_NO_ANADIDA") {
            const proveedor = detectarMetaMask();
            if (!proveedor) throw error;
            await proveedor.request({
                method: "wallet_addEthereumChain",
                params: [SEPOLIA_CHAIN_PARAMS]
            });
            await api.cambiarRed();
            return;
        }
        throw error;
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
 * `marca` y `nav` son opcionales: si se omiten se dibuja la cabecera del ejecutor, igual que antes.
 * Los otros módulos (catálogo, financiador, verificador) pasan su propio menú.
 * @param {{
 *   paginaActiva: string,
 *   onCambioCuenta?: () => void,
 *   marca?: { texto: string, href: string },
 *   nav?: Array<{ clave: string, texto: string, href: string }>
 * }} opciones
 */
export async function renderizarHeader(contenedor, opciones = {}) {
    const { paginaActiva = "dashboard", onCambioCuenta, marca, nav } = opciones;
    const marcaFinal = marca ?? { texto: "HitoFund · Ejecutor", href: "./index.html" };
    const navFinal = nav ?? [
        { clave: "dashboard", texto: "Mis Proyectos", href: "./index.html" },
        { clave: "create", texto: "Crear Proyecto", href: "./create-project.html" }
    ];
    const etiquetaNav = nav ? "Navegación principal" : "Navegación del ejecutor";
    const enlacesNav = navFinal
        .map((e) => `<a href="${escapeHtml(e.href)}" class="${paginaActiva === e.clave ? "active" : ""}">${escapeHtml(e.texto)}</a>`)
        .join("\n                    ");
    const modoReal = api.modo === "blockchain";
    const cuenta = await api.obtenerCuenta().catch(() => null);
    const [saldo, opcionesCuentas, red] = await Promise.all([
        textoSaldo(cuenta),
        opcionesCuenta(cuenta),
        modoReal ? estadoRedBlockchain() : Promise.resolve({ chainId: 11155111, nombre: "Mock Local", esCorrecta: true })
    ]);

    const pillClase = modoReal
        ? (red.esCorrecta ? "hf-mode-real" : "hf-mode-mock")
        : "hf-mode-mock";
    const pillTexto = modoReal
        ? (red.esCorrecta ? "Sepolia" : `Red: ${red.nombre}`)
        : "Mock Local";

    const botonSepolia = modoReal && !red.esCorrecta && red.error?.codigo !== "SIN_BILLETERA"
        ? `<button type="button" id="hf-switch-sepolia" class="hf-btn hf-btn-secondary hf-btn-sm">Cambiar a Sepolia</button>`
        : "";

    const avisoRed = modoReal && !red.esCorrecta
        ? `<div class="hf-alert hf-alert-warning" style="margin: 0; border-radius: 0; text-align: center; padding: 0.55rem 1rem;">
                <strong>${red.error?.codigo === "SIN_BILLETERA" ? "MetaMask no detectado:" : "Red incorrecta:"}</strong>
                ${red.error?.codigo === "SIN_BILLETERA"
                    ? "Instala la extensión MetaMask para operar en modo blockchain."
                    : `Estás conectado a <strong>${escapeHtml(red.nombre)}</strong>. Cambia a Ethereum Sepolia para firmar transacciones.`}
           </div>`
        : "";

    contenedor.innerHTML = `
        <header class="hf-header">
            <div class="hf-header-inner">
                <a class="hf-brand" href="${escapeHtml(marcaFinal.href)}">
                    <span class="hf-brand-badge">HF</span>
                    <span>${escapeHtml(marcaFinal.texto)}</span>
                </a>
                <nav class="hf-nav" aria-label="${etiquetaNav}">
                    ${enlacesNav}
                </nav>
                <div class="hf-wallet-bar">
                    <span class="hf-mode-pill ${pillClase}">${escapeHtml(pillTexto)}</span>
                    ${botonSepolia}
                    <select id="hf-account-select" class="hf-wallet-select" aria-label="Cuenta activa de billetera">
                        <option value="" ${!cuenta ? "selected" : ""}>Desconectada (Sin billetera)</option>
                        ${opcionesCuentas}
                    </select>
                    <span class="hf-balance-chip" id="hf-wallet-balance" title="Saldo disponible">
                        ${saldo}
                    </span>
                </div>
            </div>
        </header>
        ${avisoRed}
    `;

    const avisar = () => {
        if (typeof onCambioCuenta === "function") onCambioCuenta();
    };
    const redibujar = async () => {
        await renderizarHeader(contenedor, opciones);
        avisar();
    };

    const btnSepolia = contenedor.querySelector("#hf-switch-sepolia");
    if (btnSepolia) {
        btnSepolia.addEventListener("click", async () => {
            try {
                await cambiarASepoliaConFallback();
                await redibujar();
            } catch (error) {
                window.alert(error?.mensaje || error?.message || "No se pudo cambiar a Ethereum Sepolia.");
            }
        });
    }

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
            window.alert(error?.mensaje || error?.message || "Error al conectar billetera.");
        }
        await redibujar();
    });

    for (const dejar of dejarDeEscuchar) dejar();
    dejarDeEscuchar = [
        api.escuchar("cuenta", redibujar),
        api.escuchar("red", redibujar),
        api.escuchar("datos", async () => {
            const balEl = contenedor.querySelector("#hf-wallet-balance");
            if (balEl) balEl.textContent = await textoSaldo(await api.obtenerCuenta().catch(() => null));
            avisar();
        })
    ];
}

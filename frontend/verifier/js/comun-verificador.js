/** Cabecera y estados de pantalla compartidos por las páginas del verificador. */

import { api } from "../../shared/api/index.js";
import { renderizarHeader } from "../../shared/navigation/header.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { mensajeError } from "../../catalog/js/comun.js";

export function montarCabeceraVerificador({ onCambioCuenta, paginaActiva = "encargos" }) {
    return renderizarHeader(document.getElementById("hf-header-root"), {
        paginaActiva,
        onCambioCuenta,
        marca: { texto: "HitoFund · Verificador", href: "./index.html" },
        nav: [
            { clave: "inicio", texto: "Inicio", href: "../index.html" },
            { clave: "catalogo", texto: "Catálogo", href: "../catalog/index.html" },
            { clave: "encargos", texto: "Mis encargos", href: "./index.html" },
            { clave: "historial", texto: "Historial", href: "./history.html" }
        ]
    });
}

/**
 * Comprueba billetera y red antes de leer.
 * @returns {Promise<{ problema: null, cuenta: string } | { problema: "sin-billetera"|"red"|"error", cuenta: string|null, error?: unknown }>}
 */
export async function revisarAcceso() {
    let cuenta = null;
    try {
        cuenta = await api.obtenerCuenta();
        if (!cuenta) return { problema: "sin-billetera", cuenta };
        const red = await api.obtenerRed();
        if (!red.esCorrecta) return { problema: "red", cuenta };
        return { problema: null, cuenta };
    } catch (error) {
        const problema = error?.codigo === "SIN_BILLETERA" ? "sin-billetera" : "error";
        return { problema, cuenta, error };
    }
}

const ESTADOS = {
    "sin-billetera": {
        titulo: "Conecta tu billetera",
        texto: "Selecciona o conecta la cuenta del verificador para ver sus encargos.",
        boton: "Conectar billetera"
    },
    red: {
        titulo: "Red incorrecta",
        texto: "Tu billetera está en otra red. Cambia a Sepolia para leer tus encargos y firmar.",
        boton: "Cambiar a Sepolia"
    },
    error: {
        titulo: "No se pudieron leer los datos",
        texto: "",
        boton: "Reintentar"
    }
};

/**
 * Pinta un estado que impide mostrar la página, con su botón para salir de él.
 * @param {HTMLElement} contenedor
 * @param {"sin-billetera"|"red"|"error"} problema
 * @param {{ error?: unknown, reintentar: () => unknown }} opciones
 */
export function pintarEstado(contenedor, problema, { error, reintentar }) {
    const estado = ESTADOS[problema];
    const texto = error ? mensajeError(error) : estado.texto;
    contenedor.innerHTML = `
        <section class="hf-card" style="grid-column: 1 / -1; text-align: center; padding: 2.25rem;">
            <h2 style="margin-top: 0;">${escapeHtml(estado.titulo)}</h2>
            <p class="hf-muted">${escapeHtml(texto)}</p>
            <button type="button" class="hf-btn hf-btn-primary">${escapeHtml(estado.boton)}</button>
        </section>`;
    contenedor.querySelector("button").addEventListener("click", async (evento) => {
        evento.target.disabled = true;
        try {
            if (problema === "sin-billetera") await api.conectar();
            if (problema === "red") await api.cambiarRed();
            await reintentar();
        } catch (fallo) {
            pintarEstado(contenedor, problema, { error: fallo, reintentar });
        }
    });
}

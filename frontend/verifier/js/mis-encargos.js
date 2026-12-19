/** Panel "Mis encargos" (frontend/verifier/index.html). */

import { api } from "../../shared/api/index.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { ahoraCadena } from "../../executor/js/interfaz-ejecutor.js";
import { formatearFecha, tarjetaProyecto, textoPlazo } from "../../catalog/js/comun.js";
import { cargarEncargos, clasificarEncargos, GRUPOS } from "./encargos.js";
import { hayHitoEnRevision } from "./revision.js";
import { montarCabeceraVerificador, pintarEstado, revisarAcceso } from "./comun-verificador.js";

const elIdentidad = document.getElementById("encargos-identidad");
const elContenido = document.getElementById("encargos-contenido");

const SECCIONES = {
    aceptacion: { titulo: "Esperan tu aceptación", vacio: "No tienes encargos por aceptar." },
    revision: { titulo: "Con un hito por revisar", vacio: "No tienes hitos por revisar." },
    resto: { titulo: "Otros encargos", vacio: "No hay otros encargos." }
};

/** Número de la última lectura: las anteriores que terminen tarde se descartan. */
let lectura = 0;

function bloqueSituacion({ proyecto, hitos, situacion }, ahora) {
    if (!situacion.aviso) return "";
    const revisar = hayHitoEnRevision(proyecto, hitos)
        ? `<div style="margin-top: 0.5rem;"><a class="hf-btn hf-btn-primary hf-btn-sm" href="./review.html?id=${proyecto.id}">${ahora > situacion.limite ? "Ver la entrega" : "Revisar hito"}</a></div>`
        : "";
    return `
        <div class="hf-small" style="border-top: 1px solid var(--border); padding-top: 0.7rem;">
            <strong>${escapeHtml(situacion.aviso)}</strong>
            <div class="hf-muted">${escapeHtml(formatearFecha(situacion.limite))} · ${escapeHtml(textoPlazo(situacion.limite, ahora))}</div>
            ${revisar}
        </div>`;
}

function seccion(grupo, encargos, ahora) {
    const { titulo, vacio } = SECCIONES[grupo];
    const tarjetas = encargos.map((e) => tarjetaProyecto(e.proyecto, {
        href: `./assigned-project.html?id=${e.proyecto.id}`,
        extra: bloqueSituacion(e, ahora)
    })).join("");
    return `
        <h2 class="hf-section-title">${titulo} (${encargos.length})</h2>
        ${encargos.length
            ? `<section class="hf-projects-grid" data-grupo="${grupo}">${tarjetas}</section>`
            : `<p class="hf-small hf-muted">${vacio}</p>`}`;
}

async function dibujar() {
    const turno = ++lectura;
    const acceso = await revisarAcceso();
    if (turno !== lectura) return;

    elIdentidad.innerHTML = acceso.cuenta
        ? `Verificador conectado: <span class="hf-mono">${escapeHtml(acceso.cuenta)}</span>`
        : "Proyectos en los que eres el verificador designado.";
    if (acceso.problema) {
        pintarEstado(elContenido, acceso.problema, { error: acceso.error, reintentar: dibujar });
        return;
    }

    let encargos, ahora;
    try {
        [encargos, ahora] = await Promise.all([cargarEncargos(api), ahoraCadena()]);
    } catch (error) {
        if (turno === lectura) pintarEstado(elContenido, "error", { error, reintentar: dibujar });
        return;
    }
    if (turno !== lectura) return;

    if (encargos.length === 0) {
        elContenido.innerHTML = `
            <section class="hf-card" style="text-align: center; padding: 2.25rem;">
                <h2 style="margin-top: 0;">No tienes encargos</h2>
                <p class="hf-muted">Ningún proyecto designó a esta cuenta como verificador.</p>
            </section>`;
        return;
    }
    const grupos = clasificarEncargos(encargos, ahora);
    elContenido.innerHTML = GRUPOS.map((g) => seccion(g, grupos[g], ahora)).join("");
}

await montarCabeceraVerificador({ onCambioCuenta: dibujar });
await dibujar();

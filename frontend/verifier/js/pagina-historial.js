/** Historial del verificador (frontend/verifier/history.html). Las reglas están en historial.js. */

import { api } from "../../shared/api/index.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { enlaceTransaccion } from "../../executor/js/interfaz-ejecutor.js";
import {
    CLASES_ESTADO_PROYECTO,
    ETIQUETAS_ESTADO_PROYECTO,
    formatearFecha,
    formatearMontoToken
} from "../../catalog/js/comun.js";
import { cargarHistorial, DECISIONES, filtrarFilas, proyectosConDecisiones } from "./historial.js";
import { montarCabeceraVerificador, pintarEstado, revisarAcceso } from "./comun-verificador.js";

const elIdentidad = document.getElementById("historial-identidad");
const elContenido = document.getElementById("historial-contenido");

/** Lo elegido en los filtros sobrevive al redibujo, pero no al cambio de cuenta. */
let filtro = { idProyecto: null, tipo: "" };
let filas = [];
let cuentaMostrada = null;
let lectura = 0;

function detalle(f) {
    switch (f.tipo) {
        case "encargoAceptado": return "Te comprometiste a revisar sus hitos.";
        case "encargoRechazado": return "El proyecto quedó anulado.";
        case "hitoAprobado": return `Pagado al ejecutor: <strong class="hf-nowrap">${formatearMontoToken(f.monto)}</strong>`;
        default: return `Motivo: ${escapeHtml(f.motivo)}`;
    }
}

function comprobante(f) {
    const enlace = enlaceTransaccion(f.hash);
    return `<span class="hf-mono">${escapeHtml(f.hash)}</span>${enlace
        ? `<div><a href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a></div>`
        : ""}`;
}

function filaTabla(f) {
    const p = f.proyecto;
    const hito = f.indiceHito === null
        ? `<span class="hf-muted">—</span>`
        : `Hito ${f.indiceHito + 1}<div class="hf-small hf-muted">${escapeHtml(f.entregable)}</div>`;
    return `
        <tr>
            <td data-titulo="Fecha">${escapeHtml(formatearFecha(f.fecha))}</td>
            <td data-titulo="Proyecto">
                <a href="./assigned-project.html?id=${p.id}">${escapeHtml(p.titulo)}</a>
                <div style="margin-top: 0.25rem;">
                    <span class="hf-badge ${CLASES_ESTADO_PROYECTO[p.estado] || "status-void"}" title="Estado actual del proyecto">${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[p.estado] || p.estado)}</span>
                </div>
            </td>
            <td data-titulo="Hito">${hito}</td>
            <td data-titulo="Decisión"><strong>${DECISIONES[f.tipo].etiqueta}</strong></td>
            <td data-titulo="Detalle" style="white-space: pre-wrap;">${detalle(f)}</td>
            <td data-titulo="Comprobante">${comprobante(f)}</td>
        </tr>`;
}

function pintarTabla() {
    const visibles = filtrarFilas(filas, filtro);
    const caja = document.getElementById("historial-filas");
    caja.innerHTML = visibles.length
        ? `<section class="hf-card"><div class="hf-table-wrap"><table class="hf-table hf-tabla-historial">
               <thead><tr><th>Fecha</th><th>Proyecto</th><th>Hito</th><th>Decisión</th><th>Detalle</th><th>Comprobante</th></tr></thead>
               <tbody>${visibles.map(filaTabla).join("")}</tbody>
           </table></div></section>`
        : `<p class="hf-muted">Ninguna decisión coincide con los filtros.</p>`;
    document.getElementById("historial-cuenta").textContent =
        `${visibles.length} de ${filas.length} ${filas.length === 1 ? "decisión" : "decisiones"}`;
}

function pintarHistorial() {
    const proyectos = proyectosConDecisiones(filas);
    if (!proyectos.some((p) => p.id === filtro.idProyecto)) filtro.idProyecto = null;
    const opcion = (valor, texto, actual) =>
        `<option value="${escapeHtml(valor)}" ${String(valor) === String(actual) ? "selected" : ""}>${escapeHtml(texto)}</option>`;

    elContenido.innerHTML = `
        <section class="hf-card hf-filter-bar" style="margin-bottom: 0.75rem;">
            <div style="min-width: 0;">
                <label class="hf-label" for="filtro-proyecto">Proyecto</label>
                <select id="filtro-proyecto" class="hf-select" style="width: 100%;">
                    ${opcion("", "Todos los proyectos", filtro.idProyecto ?? "")}
                    ${proyectos.map((p) => opcion(p.id, `#${p.id} · ${p.titulo}`, filtro.idProyecto ?? "")).join("")}
                </select>
            </div>
            <div style="min-width: 0;">
                <label class="hf-label" for="filtro-decision">Decisión</label>
                <select id="filtro-decision" class="hf-select" style="width: 100%;">
                    ${opcion("", "Todas las decisiones", filtro.tipo)}
                    ${Object.entries(DECISIONES).map(([tipo, d]) => opcion(tipo, d.etiqueta, filtro.tipo)).join("")}
                </select>
            </div>
        </section>
        <p class="hf-result-count" id="historial-cuenta"></p>
        <div id="historial-filas"></div>`;

    elContenido.querySelector("#filtro-proyecto").addEventListener("change", (e) => {
        filtro.idProyecto = e.target.value ? Number(e.target.value) : null;
        pintarTabla();
    });
    elContenido.querySelector("#filtro-decision").addEventListener("change", (e) => {
        filtro.tipo = e.target.value;
        pintarTabla();
    });
    pintarTabla();
}

async function dibujar() {
    const turno = ++lectura;
    const acceso = await revisarAcceso();
    if (turno !== lectura) return;

    if (acceso.cuenta !== cuentaMostrada) {
        filtro = { idProyecto: null, tipo: "" };
        cuentaMostrada = acceso.cuenta;
    }
    elIdentidad.innerHTML = acceso.cuenta
        ? `Decisiones de <span class="hf-mono">${escapeHtml(acceso.cuenta)}</span> como verificador.`
        : "Tus decisiones como verificador.";
    if (acceso.problema) {
        pintarEstado(elContenido, acceso.problema, { error: acceso.error, reintentar: dibujar });
        return;
    }

    let leidas;
    try {
        leidas = await cargarHistorial(api);
    } catch (error) {
        if (turno === lectura) pintarEstado(elContenido, "error", { error, reintentar: dibujar });
        return;
    }
    if (turno !== lectura) return;
    filas = leidas;

    if (filas.length === 0) {
        elContenido.innerHTML = `
            <section class="hf-card" style="text-align: center; padding: 2.25rem;">
                <h2 style="margin-top: 0;">Sin historial</h2>
                <p class="hf-muted">Esta cuenta todavía no tomó ninguna decisión como verificador.</p>
                <a class="hf-btn hf-btn-secondary" href="./index.html">Ir a Mis encargos</a>
            </section>`;
        return;
    }
    pintarHistorial();
}

await montarCabeceraVerificador({ paginaActiva: "historial", onCambioCuenta: dibujar });
await dibujar();

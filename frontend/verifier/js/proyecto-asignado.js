/**
 * Encargo asignado (frontend/verifier/assigned-project.html?id=N): datos del proyecto y
 * aceptación o rechazo del encargo.
 */

import { api, comoHitoFundError, formatearDuracion, ETIQUETAS_ESTADO_HITO } from "../../shared/api/index.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import {
    ahoraCadena,
    cargarMetadatos,
    obtenerProyectoConHitos
} from "../../executor/js/interfaz-ejecutor.js";
import {
    CLASES_ESTADO_HITO,
    CLASES_ESTADO_PROYECTO,
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    formatearFecha,
    formatearMontoToken,
    mensajeError,
    textoPlazo,
    urlSegura
} from "../../catalog/js/comun.js";
import { accionesEncargo, conflictoIntereses, ejecutarAccion } from "./encargos.js";
import { estadoRevision, puedeCancelarPorVencimiento } from "./revision.js";
import { montarCabeceraVerificador, pintarEstado, revisarAcceso } from "./comun-verificador.js";

const idProyecto = Number(new URLSearchParams(location.search).get("id"));
const elTitulo = document.getElementById("encargo-titulo");
const elSubtitulo = document.getElementById("encargo-subtitulo");
const elResultado = document.getElementById("encargo-resultado");
const elContenido = document.getElementById("encargo-contenido");

const ACCIONES = {
    aceptar: {
        boton: "Aceptar encargo",
        clase: "hf-btn-primary",
        pregunta: "Al aceptar te comprometes a revisar las evidencias de cada hito dentro del plazo. El proyecto se abrirá a financiación.",
        confirmar: "Sí, aceptar",
        exito: "Aceptaste el encargo. El proyecto ya está en financiación."
    },
    rechazar: {
        boton: "Rechazar encargo",
        clase: "hf-btn-danger",
        pregunta: "Al rechazar, el proyecto queda anulado de forma definitiva.",
        confirmar: "Sí, rechazar",
        exito: "Rechazaste el encargo. El proyecto quedó anulado."
    },
    resolver: {
        boton: "Cerrar encargo vencido",
        clase: "hf-btn-secondary",
        pregunta: "El proyecto quedará anulado de forma definitiva.",
        confirmar: "Sí, anular el proyecto",
        exito: "Se cerró el encargo vencido. El proyecto quedó anulado."
    }
};

/** Acción que espera confirmación, transacción en curso y último resultado (sobreviven al redibujo). */
let porConfirmar = null;
let pendiente = null;
let resultado = null;
let cuentaMostrada = null;
let lectura = 0;

function pintarResultado(cuenta) {
    const r = resultado?.cuenta === cuenta ? resultado : null;
    elResultado.hidden = !r;
    if (!r) return;
    elResultado.className = `hf-alert hf-alert-${r.tipo}`;
    const tx = r.tx;
    const comprobante = !tx ? "" : `
        <div class="hf-small" style="margin-top: 0.35rem;">
            Comprobante: <span class="hf-mono">${escapeHtml(tx.hash)}</span> · bloque ${tx.bloque} ·
            ${escapeHtml(formatearFecha(tx.timestamp))}
            ${tx.enlaceExplorador
                ? ` · <a href="${escapeHtml(tx.enlaceExplorador)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>`
                : " · transacción simulada"}
        </div>`;
    elResultado.innerHTML = `<strong>${escapeHtml(r.texto)}</strong>${comprobante}`;
}

function bloqueAcciones(p, permitidas) {
    const nombres = ["aceptar", "rechazar", "resolver"].filter((a) => permitidas[a]);
    if (!pendiente && !permitidas.nota && nombres.length === 0) return "";

    let cuerpo;
    if (pendiente) {
        cuerpo = `
            <p class="hf-small"><span class="hf-spinner"></span> ${pendiente.hash
                ? `Transacción enviada, esperando confirmación: <span class="hf-mono">${escapeHtml(pendiente.hash)}</span>`
                : "Confirma la operación en tu billetera…"}</p>
            <div class="hf-inline-actions">${nombres.map((a) => `<button type="button" class="hf-btn ${ACCIONES[a].clase}" disabled>${ACCIONES[a].boton}</button>`).join("")}</div>`;
    } else if (porConfirmar && permitidas[porConfirmar]) {
        const a = ACCIONES[porConfirmar];
        cuerpo = `
            <p><strong>¿Confirmas?</strong> ${escapeHtml(a.pregunta)}</p>
            <div class="hf-inline-actions">
                <button type="button" class="hf-btn ${a.clase}" data-confirmar="${porConfirmar}">${a.confirmar}</button>
                <button type="button" class="hf-btn hf-btn-secondary" data-volver>Volver</button>
            </div>`;
    } else {
        cuerpo = `<div class="hf-inline-actions">${nombres.map((a) => `<button type="button" class="hf-btn ${ACCIONES[a].clase}" data-accion="${a}">${ACCIONES[a].boton}</button>`).join("")}</div>`;
    }
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Tu respuesta</h2>
            ${permitidas.nota ? `<p class="hf-small hf-muted">${escapeHtml(permitidas.nota)}</p>` : ""}
            ${cuerpo}
        </section>`;
}

/**
 * Acceso a la revisión, solo para el verificador designado: con un hito en revisión, o con el
 * plazo de entrega vencido (desde ahí se puede cancelar el proyecto).
 */
function bloqueRevision(p, cuenta, ahora, puedeCancelar) {
    const { caso, indice, limite } = estadoRevision({ proyecto: p, hitos: p.hitos, cuenta, ahora });
    if (caso === "sin-revision" && puedeCancelar) {
        return `
            <section class="hf-card">
                <h2 class="hf-section-title" style="margin-top: 0;">Hito ${indice + 1}: plazo de entrega vencido</h2>
                <p class="hf-small hf-muted">No hay una entrega presentada. Puedes cancelar el proyecto.</p>
                <a class="hf-btn hf-btn-secondary" href="./review.html?id=${p.id}">Ver cancelación</a>
            </section>`;
    }
    if (caso !== "abierta" && caso !== "vencida") return "";
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Hito ${indice + 1} en revisión</h2>
            <p class="hf-small hf-muted">${caso === "vencida" ? "Venció el plazo de revisión" : "Revisar hasta"}: ${escapeHtml(formatearFecha(limite))} · ${escapeHtml(textoPlazo(limite, ahora))}</p>
            <a class="hf-btn hf-btn-primary" href="./review.html?id=${p.id}">${caso === "vencida" ? "Ver la entrega" : "Revisar evidencia"}</a>
        </section>`;
}

function filaHito(h, i, p, metadatos) {
    const criterio = !metadatos
        ? `<span class="hf-muted">No verificado</span>`
        : metadatos.criterios[i]
            ? escapeHtml(metadatos.criterios[i])
            : `<span class="hf-muted">Los metadatos no definen un criterio</span>`;
    const actual = i === p.hitoActual && p.estado === "EnEjecucion" ? " <strong>(actual)</strong>" : "";
    return `
        <tr>
            <td>${i + 1}${actual}</td>
            <td><strong>${escapeHtml(h.entregable)}</strong></td>
            <td>${criterio}</td>
            <td class="hf-nowrap hf-right">${formatearMontoToken(h.monto)}</td>
            <td class="hf-nowrap">${escapeHtml(formatearFecha(h.fechaLimite))}</td>
            <td><span class="hf-badge ${CLASES_ESTADO_HITO[h.estado] || ""}">${escapeHtml(ETIQUETAS_ESTADO_HITO[h.estado] || h.estado)}</span></td>
        </tr>`;
}

function bloqueMetadatos(p, metadatos) {
    const url = urlSegura(p.metadatosURI);
    const origen = `
        <div class="hf-small hf-muted" style="margin-top: 0.6rem; word-break: break-all;">
            ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Archivo de metadatos</a> · ` : ""}
            SHA-256 registrado: <span class="hf-mono">${escapeHtml(p.metadatosHash)}</span>
        </div>`;
    if (!metadatos) {
        return `
            <div class="hf-alert hf-alert-warning">
                <strong>Descripción y criterios sin verificar.</strong> No se pudo obtener un archivo de metadatos
                que coincida con el hash registrado en el contrato, así que no se muestran. Pide al ejecutor
                el archivo original antes de aceptar.
                ${origen}
            </div>`;
    }
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Descripción</h2>
            <p style="margin: 0;">${metadatos.descripcion ? escapeHtml(metadatos.descripcion) : "Los metadatos no incluyen una descripción."}</p>
            <div class="hf-small hf-muted" style="margin-top: 0.6rem;">Verificada contra el hash registrado.</div>
            ${origen}
        </section>`;
}

async function dibujar() {
    const turno = ++lectura;
    if (!Number.isInteger(idProyecto) || idProyecto <= 0) {
        elTitulo.textContent = "Proyecto no encontrado";
        elContenido.innerHTML = `<div class="hf-alert hf-alert-danger">El número del proyecto falta o no es válido.</div>`;
        return;
    }

    const acceso = await revisarAcceso();
    if (turno !== lectura) return;
    if (acceso.cuenta !== cuentaMostrada) {
        porConfirmar = null;
        cuentaMostrada = acceso.cuenta;
    }
    if (acceso.problema) {
        elSubtitulo.textContent = "";
        pintarResultado(acceso.cuenta);
        pintarEstado(elContenido, acceso.problema, { error: acceso.error, reintentar: dibujar });
        return;
    }

    let p, aportes, ahora, metadatos, puedeCancelar;
    try {
        p = await obtenerProyectoConHitos(idProyecto);
        [aportes, ahora, metadatos, puedeCancelar] = await Promise.all([
            api.obtenerAportes(p.id),
            ahoraCadena(),
            cargarMetadatos(p),
            puedeCancelarPorVencimiento(api, p, acceso.cuenta)
        ]);
    } catch (error) {
        if (turno === lectura) pintarEstado(elContenido, "error", { error, reintentar: dibujar });
        return;
    }
    if (turno !== lectura) return;

    document.title = `${p.titulo} · HitoFund`;
    elTitulo.textContent = p.titulo;
    elSubtitulo.innerHTML = `
        <span class="hf-badge hf-badge-category">${escapeHtml(ETIQUETAS_CATEGORIA[p.categoria] || "General")}</span>
        <span class="hf-badge ${CLASES_ESTADO_PROYECTO[p.estado] || "status-void"}">${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[p.estado] || p.estado)}</span>
        <span class="hf-muted">ID #${p.id}</span>`;

    const conflicto = conflictoIntereses({ proyecto: p, cuenta: acceso.cuenta, aportes });
    const ejecutor = metadatos?.ejecutorNombre
        ? `${escapeHtml(metadatos.ejecutorNombre)}${metadatos.ejecutorOrganizacion ? ` · ${escapeHtml(metadatos.ejecutorOrganizacion)}` : ""}<div class="hf-mono hf-small hf-muted">${escapeHtml(p.ejecutor)}</div>`
        : `<span class="hf-mono">${escapeHtml(p.ejecutor)}</span>`;

    pintarResultado(acceso.cuenta);
    elContenido.innerHTML = `
        ${conflicto.length ? `<div class="hf-alert hf-alert-danger"><strong>Conflicto de intereses:</strong> esta cuenta también es ${conflicto.join(" y ")} del proyecto. Un verificador debe ser independiente.</div>` : ""}
        <div class="hf-detail-grid">
            <div class="hf-stack" style="min-width: 0;">
                ${bloqueMetadatos(p, metadatos)}
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Hitos y criterios de aceptación (${p.cantidadHitos})</h2>
                    <div class="hf-table-wrap"><table class="hf-table">
                        <thead><tr><th>#</th><th>Entregable</th><th>Criterio de aceptación</th><th class="hf-right">Pago</th><th>Fecha límite</th><th>Estado</th></tr></thead>
                        <tbody>${p.hitos.map((h, i) => filaHito(h, i, p, metadatos)).join("")}</tbody>
                    </table></div>
                </section>
            </div>
            <div class="hf-stack" style="min-width: 0;">
                ${bloqueRevision(p, acceso.cuenta, ahora, puedeCancelar)}
                ${bloqueAcciones(p, accionesEncargo({ proyecto: p, cuenta: acceso.cuenta, ahora }))}
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Datos del encargo</h2>
                    <dl class="hf-dl">
                        <dt>Meta</dt><dd><strong>${formatearMontoToken(p.meta)}</strong></dd>
                        <dt>Ejecutor</dt><dd>${ejecutor}</dd>
                        <dt>Verificador</dt><dd class="hf-mono">${escapeHtml(p.verificador)}</dd>
                        <dt>Creado</dt><dd>${escapeHtml(formatearFecha(p.creadoEn))}</dd>
                        <dt>Aceptar hasta</dt>
                        <dd>${escapeHtml(formatearFecha(p.fechaLimiteAceptacion))}
                            ${p.estado === "EsperandoVerificador" ? `<div class="hf-small hf-muted">${escapeHtml(textoPlazo(p.fechaLimiteAceptacion, ahora))}</div>` : ""}</dd>
                        <dt>Financiación hasta</dt><dd>${escapeHtml(formatearFecha(p.fechaLimiteFinanciacion))}</dd>
                        <dt>Plazo de revisión</dt><dd>${escapeHtml(formatearDuracion(p.plazoRevision))} por hito</dd>
                    </dl>
                </section>
            </div>
        </div>`;

    conectarBotones();
}

function conectarBotones() {
    elContenido.querySelectorAll("[data-accion]").forEach((boton) => {
        boton.addEventListener("click", () => {
            porConfirmar = boton.dataset.accion;
            resultado = null;
            dibujar();
        });
    });
    elContenido.querySelector("[data-volver]")?.addEventListener("click", () => {
        porConfirmar = null;
        dibujar();
    });
    elContenido.querySelector("[data-confirmar]")?.addEventListener("click", (evento) => {
        enviar(evento.target.dataset.confirmar);
    });
}

async function enviar(accion) {
    if (pendiente) return;
    const cuenta = cuentaMostrada;
    pendiente = { hash: null };
    porConfirmar = null;
    // Se deshabilita ya, sin esperar al redibujo.
    elContenido.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try {
        await dibujar();
        const tx = await ejecutarAccion(api, accion, idProyecto, {
            alEnviar: (hash) => {
                pendiente = { hash };
                dibujar();
            }
        });
        resultado = { cuenta, tipo: "success", texto: ACCIONES[accion].exito, tx };
    } catch (error) {
        const rechazada = comoHitoFundError(error).codigo === "FIRMA_RECHAZADA";
        resultado = {
            cuenta,
            tipo: rechazada ? "warning" : "danger",
            texto: rechazada ? `${mensajeError(error)} No se envió nada.` : mensajeError(error)
        };
    } finally {
        pendiente = null;
    }
    await dibujar();
}

await montarCabeceraVerificador({ onCambioCuenta: dibujar });
await dibujar();

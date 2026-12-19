/**
 * Utilidades compartidas por el catálogo y el panel del financiador (Módulo 03).
 *
 * Solo contiene presentación y cálculos de lectura. Las reglas de negocio (quién puede aportar,
 * plazos, montos) las valida el contrato; aquí se replican únicamente para avisar al usuario
 * antes de que firme.
 */

import {
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    formatearFecha,
    formatearDuracion,
    comoHitoFundError
} from "../../shared/api/index.js";
import { formatearMontoToken } from "../../shared/evidence/money.js";
import { CLASES_ESTADO_PROYECTO, CLASES_ESTADO_HITO } from "../../executor/js/interfaz-ejecutor.js";

export { CLASES_ESTADO_PROYECTO, CLASES_ESTADO_HITO, ETIQUETAS_CATEGORIA, ETIQUETAS_ESTADO_PROYECTO, formatearFecha };
export { formatearMontoToken };

/**
 * Estados que se muestran en el catálogo. Un proyecto que aún espera a su verificador (o fue
 * anulado) no está abierto al público: el catálogo solo lista proyectos ya aceptados.
 */
export const ESTADOS_CATALOGO = Object.freeze(["Financiando", "EnEjecucion", "Completado", "Fallido", "Cancelado"]);

/** @param {{estado: string}} proyecto */
export function esVisibleEnCatalogo(proyecto) {
    return ESTADOS_CATALOGO.includes(proyecto.estado);
}

/** Escapa texto para insertarlo en HTML (los títulos y enlaces vienen de usuarios). */
export function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/** Solo permite enlaces http(s); cualquier otra cosa (javascript:, data:) se descarta. */
export function urlSegura(url) {
    try {
        const u = new URL(String(url || "").trim());
        return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch {
        return null;
    }
}

/** Porcentaje entero 0-100 sin usar decimales flotantes sobre dinero. */
export function porcentaje(parte, total) {
    const p = BigInt(parte ?? 0);
    const t = BigInt(total ?? 0);
    if (t <= 0n) return 0;
    return Math.min(100, Math.max(0, Number((p * 100n) / t)));
}

/** Lo que aún falta para llegar a la meta. */
export function restanteParaMeta(proyecto) {
    const r = BigInt(proyecto.meta) - BigInt(proyecto.recaudado);
    return r > 0n ? r : 0n;
}

/**
 * Saldo que el contrato tiene hoy en custodia para este proyecto.
 * - Mientras se financia o se ejecuta: lo recaudado menos lo ya pagado al ejecutor.
 * - Si se canceló o falló: lo congelado menos lo ya reembolsado.
 * - Anulado o sin fondos: 0.
 */
export function saldoCustodiado(proyecto) {
    switch (proyecto.estado) {
        case "Financiando":
        case "EnEjecucion":
        case "Completado":
            return BigInt(proyecto.recaudado) - BigInt(proyecto.pagado);
        case "Cancelado":
        case "Fallido":
            return BigInt(proyecto.saldoReembolsable) - BigInt(proyecto.totalReembolsado);
        default:
            return 0n;
    }
}

/** "Faltan 3 d" / "Venció hace 2 d" según la hora de la cadena. */
export function textoPlazo(limite, ahora) {
    if (!limite) return "—";
    const dif = limite - ahora;
    return dif >= 0 ? `Quedan ${formatearDuracion(dif)}` : `Venció hace ${formatearDuracion(-dif)}`;
}

/** Mensaje amigable de cualquier error (los de la interfaz común ya traen texto en español). */
export function mensajeError(error) {
    const e = comoHitoFundError(error);
    return e?.mensaje || e?.message || "Ocurrió un error inesperado.";
}

/** Tarjeta de un proyecto, usada en el catálogo y en "Mis aportes". */
export function tarjetaProyecto(p, { href, extra = "" }) {
    const pct = porcentaje(p.recaudado, p.meta);
    return `
        <article class="hf-card hf-project-card">
            <div class="hf-card-top">
                <div>
                    <div class="hf-meta-row" style="margin-bottom: 0.35rem;">
                        <span class="hf-badge hf-badge-category">${escapeHtml(ETIQUETAS_CATEGORIA[p.categoria] || "General")}</span>
                        <span>ID #${p.id}</span>
                    </div>
                    <h2 class="hf-project-title">${escapeHtml(p.titulo)}</h2>
                </div>
                <span class="hf-badge ${CLASES_ESTADO_PROYECTO[p.estado] || "status-void"}">
                    ${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[p.estado] || "Desconocido")}
                </span>
            </div>
            <div class="hf-progress-wrap">
                <div class="hf-progress-labels">
                    <span><strong>${formatearMontoToken(p.recaudado)}</strong> de ${formatearMontoToken(p.meta)}</span>
                    <span>${pct}%</span>
                </div>
                <div class="hf-progress-track"><div class="hf-progress-fill" style="width: ${pct}%"></div></div>
            </div>
            <div class="hf-small hf-muted">
                Hitos: ${p.cantidadHitos} · Financiación hasta ${escapeHtml(formatearFecha(p.fechaLimiteFinanciacion))}
            </div>
            ${extra}
            <div class="hf-actions-row">
                <a href="${escapeHtml(href)}" class="hf-btn hf-btn-secondary hf-btn-sm">Ver detalle</a>
            </div>
        </article>`;
}

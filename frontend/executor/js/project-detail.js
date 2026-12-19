import {
    api,
    comoHitoFundError,
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    ETIQUETAS_ESTADO_HITO
} from "../../shared/api/index.js";
import { formatearMontoToken } from "../../shared/evidence/money.js";
import { puedePresentarEvidencia, HASH_CERO } from "../../shared/evidence/validation.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { renderizarHeader } from "../../shared/navigation/header.js";
import {
    CLASES_ESTADO_PROYECTO,
    CLASES_ESTADO_HITO,
    ETIQUETAS_ROL,
    ahoraCadena,
    obtenerProyectoConHitos,
    cargarMetadatos,
    obtenerTransacciones,
    enlaceTransaccion
} from "./interfaz-ejecutor.js";

function sanitizarUrlSegura(url) {
    try {
        const parsed = new URL(String(url || "").trim());
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.href;
        }
    } catch {
        // URL inválida o esquema no permitido
    }
    return "#";
}

function formatearFecha(unixSeconds) {
    if (!unixSeconds || Number(unixSeconds) <= 0) return "—";
    return new Date(Number(unixSeconds) * 1000).toLocaleString("es-PE", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function mostrarAlerta(tipo, html) {
    const el = document.getElementById("detail-alert");
    el.className = `hf-alert hf-alert-${tipo}`;
    el.innerHTML = html;
    el.hidden = false;
}

async function cargarDetalle() {
    const params = new URLSearchParams(window.location.search);
    const idParam = params.get("id");
    const contentEl = document.getElementById("detail-content");

    if (!idParam || Number.isNaN(Number(idParam))) {
        document.getElementById("detail-title").textContent = "Proyecto no especificado";
        mostrarAlerta("danger", "Falta el parámetro <code>?id=</code> en la URL.");
        contentEl.innerHTML = "";
        return;
    }

    let p;
    try {
        p = await obtenerProyectoConHitos(Number(idParam));
    } catch (err) {
        console.error("[HitoFund]", err);
        document.getElementById("detail-title").textContent = "Proyecto no encontrado";
        mostrarAlerta("danger", escapeHtml(comoHitoFundError(err).mensaje));
        contentEl.innerHTML = "";
        return;
    }

    const cuenta = await api.obtenerCuenta();
    const esEjecutor = cuenta && p.ejecutor.toLowerCase() === cuenta.toLowerCase();
    const rolActual = ETIQUETAS_ROL[await api.obtenerRol(p.id)] || "Visitante";
    const ahora = await ahoraCadena();
    // Descripción, nombres y criterios: del JSON de metadatos, solo si su SHA-256 coincide.
    const metadatos = await cargarMetadatos(p);
    let transacciones = [];
    let errorHistorial = "";
    try {
        transacciones = await obtenerTransacciones(p.id);
    } catch (err) {
        console.error("[HitoFund]", err);
        errorHistorial = comoHitoFundError(err).mensaje;
    }

    document.getElementById("detail-title").textContent = `#${p.id} · ${p.titulo}`;
    document.getElementById("detail-subtitle").innerHTML = `
        <span class="hf-badge hf-badge-category">${escapeHtml(ETIQUETAS_CATEGORIA[p.categoria] || "General")}</span>
        <span class="hf-badge ${CLASES_ESTADO_PROYECTO[p.estado] || "status-void"}">
            ${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[p.estado] || "Desconocido")}
        </span>
        <span style="margin-left: 0.4rem;">Tu rol actual: <strong>${escapeHtml(rolActual)}</strong></span>
    `;

    if (!esEjecutor) {
        mostrarAlerta(
            "warning",
            "<strong>Modo solo lectura:</strong> La cuenta conectada no corresponde al ejecutor de este proyecto. Las acciones de escritura están bloqueadas."
        );
    } else {
        document.getElementById("detail-alert").hidden = true;
    }

    const hActual = p.hitos[p.hitoActual];
    const evalEvidencia = hActual
        ? puedePresentarEvidencia(p, hActual, p.hitoActual, cuenta, ahora)
        : { permitido: false, esReenvio: false };

    const revisionVigente =
        p.estado === "EnEjecucion" &&
        hActual &&
        hActual.estado === "EnRevision" &&
        ahora <= Number(hActual.fechaEnvio) + Number(p.plazoRevision);

    const puedeCancelar = esEjecutor && (
        p.estado === "EsperandoVerificador" ||
        p.estado === "Financiando" ||
        (p.estado === "EnEjecucion" && !revisionVigente)
    );

    const hitosHtml = p.hitos.map((h, idx) => {
        const esActual = p.estado === "EnEjecucion" && idx === p.hitoActual;
        const ev = puedePresentarEvidencia(p, h, idx, cuenta, ahora);
        const criterio = metadatos?.criterios[idx];
        const enlaceEv = h.evidenciaURI
            ? `<a href="${escapeHtml(sanitizarUrlSegura(h.evidenciaURI))}" target="_blank" rel="noopener noreferrer">Abrir en Drive</a>`
            : "Sin entrega";
        const hashEv = h.evidenciaHash && h.evidenciaHash !== HASH_CERO
            ? `<div class="hf-mono" style="font-size: 0.76rem; color: var(--text-soft);">${escapeHtml(h.evidenciaHash)}</div>`
            : "";

        return `
            <tr style="${esActual ? "background: #f8fbff;" : ""}">
                <td>
                    <strong>#${idx + 1}</strong>
                    ${esActual ? `<div class="hf-badge status-active" style="margin-top: 0.25rem;">Actual</div>` : ""}
                </td>
                <td>
                    <strong>${escapeHtml(h.entregable)}</strong>
                    <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 0.25rem;">
                        ${escapeHtml(criterio || "Ver criterio en metadatos JSON")}
                    </div>
                    ${h.motivoRechazo ? `
                        <div class="hf-alert hf-alert-danger" style="margin: 0.5rem 0 0; padding: 0.45rem 0.65rem; font-size: 0.82rem;">
                            <strong>Motivo de rechazo:</strong> ${escapeHtml(h.motivoRechazo)}
                        </div>
                    ` : ""}
                </td>
                <td><strong>${formatearMontoToken(h.monto)}</strong></td>
                <td>${formatearFecha(h.fechaLimite)}</td>
                <td>
                    <span class="hf-badge ${CLASES_ESTADO_HITO[h.estado] || "milestone-pending"}">
                        ${escapeHtml(ETIQUETAS_ESTADO_HITO[h.estado])}
                    </span>
                    <div style="font-size: 0.78rem; color: var(--text-soft); margin-top: 0.2rem;">
                        Intentos: ${h.intentos || 0}
                    </div>
                </td>
                <td>
                    ${enlaceEv}
                    ${hashEv}
                </td>
                <td>
                    ${ev.permitido ? `
                        <a href="./evidence.html?id=${p.id}&hito=${idx}" class="hf-btn hf-btn-primary hf-btn-sm">
                            ${ev.esReenvio ? "Reenviar" : "Presentar"}
                        </a>
                    ` : `<span style="font-size: 0.8rem; color: var(--text-soft);">—</span>`}
                </td>
            </tr>
        `;
    }).join("");

    const txHtml = transacciones.length > 0
        ? transacciones.map((tx) => `
            <tr>
                <td><strong>${escapeHtml(tx.tipo)}</strong></td>
                <td>${escapeHtml(tx.detalle)}</td>
                <td>${formatearFecha(tx.fecha)}</td>
                <td>
                    ${enlaceTransaccion(tx.hash)
                        ? `<a href="${escapeHtml(enlaceTransaccion(tx.hash))}" target="_blank" rel="noopener noreferrer" class="hf-mono">
                            ${escapeHtml(tx.hash.slice(0, 14))}...
                        </a>`
                        : `<span class="hf-mono">${escapeHtml(tx.hash)}</span>`}
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="4" style="color: var(--text-soft);">${escapeHtml(errorHistorial || "Sin transacciones registradas en el historial local.")}</td></tr>`;

    contentEl.innerHTML = `
        <section class="hf-grid-kpi">
            <article class="hf-card">
                <div class="hf-kpi-label">Meta total</div>
                <div class="hf-kpi-value">${formatearMontoToken(p.meta)}</div>
                <div class="hf-kpi-sub">Financiación límite: ${formatearFecha(p.fechaLimiteFinanciacion)}</div>
            </article>
            <article class="hf-card">
                <div class="hf-kpi-label">Financiación recibida</div>
                <div class="hf-kpi-value">${formatearMontoToken(p.recaudado)}</div>
                <div class="hf-kpi-sub">Saldo pagado al ejecutor: ${formatearMontoToken(p.pagado)}</div>
            </article>
            <article class="hf-card">
                <div class="hf-kpi-label">Actores</div>
                <div style="font-size: 0.84rem; margin-top: 0.35rem;">
                    <div><strong>Ejecutor:</strong> <span class="hf-mono">${escapeHtml(p.ejecutor)}</span></div>
                    <div style="margin-top: 0.25rem;"><strong>Verificador:</strong> <span class="hf-mono">${escapeHtml(p.verificador)}</span></div>
                </div>
            </article>
        </section>

        <section class="hf-form-section">
            <h2 class="hf-section-title">Información general y metadatos</h2>
            <p style="margin-top: 0;">${escapeHtml(metadatos?.descripcion || "Sin descripción local (consultar metadatos JSON en Drive).")}</p>
            <div class="hf-form-grid" style="font-size: 0.88rem;">
                <div><strong>Ejecutor / Organización:</strong> ${escapeHtml(metadatos?.ejecutorNombre || "—")} · ${escapeHtml(metadatos?.ejecutorOrganizacion || "—")}</div>
                <div><strong>Límite aceptación verificador:</strong> ${formatearFecha(p.fechaLimiteAceptacion)}</div>
                <div><strong>Metadatos Drive:</strong> <a href="${escapeHtml(sanitizarUrlSegura(p.metadatosURI))}" target="_blank" rel="noopener noreferrer">Abrir JSON en Drive</a></div>
                <div><strong>Hash SHA-256 metadatos:</strong> <span class="hf-mono">${escapeHtml(p.metadatosHash)}</span></div>
            </div>
            <div class="hf-actions-row" style="margin-top: 1rem;">
                ${evalEvidencia.permitido ? `
                    <a href="./evidence.html?id=${p.id}&hito=${p.hitoActual}" class="hf-btn hf-btn-primary">
                        ${evalEvidencia.esReenvio ? `Reenviar evidencia (Hito #${p.hitoActual + 1})` : `Presentar evidencia (Hito #${p.hitoActual + 1})`}
                    </a>
                ` : ""}
                ${puedeCancelar ? `
                    <button type="button" id="btn-cancel-project" class="hf-btn hf-btn-danger">
                        Cancelar proyecto
                    </button>
                ` : ""}
            </div>
        </section>

        <section class="hf-form-section">
            <h2 class="hf-section-title">Listado de hitos (${p.cantidadHitos})</h2>
            <div class="hf-table-wrap">
                <table class="hf-table">
                    <thead>
                        <tr>
                            <th>Hito</th>
                            <th>Entregable y criterio</th>
                            <th>Monto</th>
                            <th>Fecha límite</th>
                            <th>Estado</th>
                            <th>Evidencia y SHA-256</th>
                            <th>Acción</th>
                        </tr>
                    </thead>
                    <tbody>${hitosHtml}</tbody>
                </table>
            </div>
        </section>

        <section class="hf-form-section">
            <h2 class="hf-section-title">Historial de transacciones y Etherscan</h2>
            <div class="hf-table-wrap">
                <table class="hf-table">
                    <thead>
                        <tr>
                            <th>Evento</th>
                            <th>Detalle</th>
                            <th>Fecha</th>
                            <th>Transacción</th>
                        </tr>
                    </thead>
                    <tbody>${txHtml}</tbody>
                </table>
            </div>
        </section>
    `;

    const btnCancel = document.getElementById("btn-cancel-project");
    if (btnCancel) {
        btnCancel.addEventListener("click", async () => {
            if (!window.confirm("¿Confirmas cancelar este proyecto? Esta acción no se puede revertir.")) return;
            btnCancel.disabled = true;
            btnCancel.innerHTML = `<span class="hf-spinner"></span> Cancelando...`;
            try {
                await api.cancelar(p.id);
                await cargarDetalle();
            } catch (err) {
                console.error("[HitoFund]", err);
                mostrarAlerta("danger", escapeHtml(comoHitoFundError(err).mensaje));
                btnCancel.disabled = false;
                btnCancel.textContent = "Cancelar proyecto";
            }
        });
    }
}

async function refrescar() {
    try {
        await cargarDetalle();
    } catch (err) {
        console.error("[HitoFund]", err);
        mostrarAlerta("danger", escapeHtml(comoHitoFundError(err).mensaje));
    }
}

async function init() {
    const headerRoot = document.getElementById("hf-header-root");
    await renderizarHeader(headerRoot, {
        paginaActiva: "detail",
        onCambioCuenta: () => refrescar()
    });
    await refrescar();
}

init();

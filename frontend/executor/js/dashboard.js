import {
    api,
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    ESTADOS_PROYECTO,
    ETIQUETAS_ESTADO_HITO
} from "../../shared/api/index.js";
import { formatearMontoToken, sumarMontos } from "../../shared/evidence/money.js";
import { puedePresentarEvidencia } from "../../shared/evidence/validation.js";
import { renderizarHeader } from "../../shared/navigation/header.js";
import { CLASES_ESTADO_PROYECTO, ahoraCadena } from "./interfaz-ejecutor.js";

function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function calcularPorcentaje(parteStr, totalStr) {
    const parte = BigInt(parteStr || "0");
    const total = BigInt(totalStr || "0");
    if (total <= 0n) return 0;
    const pct = Number((parte * 100n) / total);
    return Math.min(100, Math.max(0, pct));
}

function resumenHitosTexto(hitos) {
    const aprobados = hitos.filter((h) => h.estado === "Aprobado").length;
    const enRev = hitos.filter((h) => h.estado === "EnRevision").length;
    const rechazados = hitos.filter((h) => h.estado === "Rechazado").length;
    return `${hitos.length} hitos (${aprobados} aprobados · ${enRev} en revisión · ${rechazados} rechazados)`;
}

async function renderizarDashboard() {
    const cuenta = await api.obtenerCuenta();
    const identityEl = document.getElementById("executor-identity");
    const warningEl = document.getElementById("wallet-warning");
    const container = document.getElementById("projects-container");

    if (!cuenta) {
        identityEl.textContent = "Conecta tu billetera para identificarte como ejecutor.";
        warningEl.hidden = false;
        document.getElementById("kpi-total").textContent = "0";
        document.getElementById("kpi-activos").textContent = "0 en ejecución";
        document.getElementById("kpi-recaudado").textContent = "0 htPEN";
        document.getElementById("kpi-pagado").textContent = "0 htPEN";
        document.getElementById("kpi-atencion").textContent = "0";
        container.innerHTML = "";
        return;
    }

    warningEl.hidden = true;
    identityEl.innerHTML = `Ejecutor conectado: <span class="hf-mono">${escapeHtml(cuenta)}</span>`;

    const { comoEjecutor } = await api.misProyectos();
    const propios = await Promise.all(
        comoEjecutor.map(async (p) => ({ ...p, hitos: await api.obtenerHitos(p.id) }))
    );
    const ahora = await ahoraCadena();

    // KPIs sobre los proyectos del ejecutor conectado
    const enEjecucion = propios.filter((p) => p.estado === "EnEjecucion").length;
    const totalRecaudado = sumarMontos(propios.map((p) => p.recaudado));
    const totalPagado = sumarMontos(propios.map((p) => p.pagado));
    const atencion = propios.filter((p) => {
        if (p.estado !== "EnEjecucion") return false;
        const hActual = p.hitos[p.hitoActual];
        return puedePresentarEvidencia(p, hActual, p.hitoActual, cuenta, ahora).permitido;
    }).length;

    document.getElementById("kpi-total").textContent = String(propios.length);
    document.getElementById("kpi-activos").textContent = `${enEjecucion} en ejecución`;
    document.getElementById("kpi-recaudado").textContent = formatearMontoToken(totalRecaudado);
    document.getElementById("kpi-pagado").textContent = formatearMontoToken(totalPagado);
    document.getElementById("kpi-atencion").textContent = String(atencion);

    const estadoFiltro = document.getElementById("filter-estado").value;
    const textoFiltro = document.getElementById("filter-busqueda").value.trim().toLowerCase();

    const filtrados = propios.filter((p) => {
        // Las opciones del filtro usan el índice del enum (mismo orden que en Solidity).
        if (estadoFiltro !== "all" && p.estado !== ESTADOS_PROYECTO[Number(estadoFiltro)]) return false;
        if (textoFiltro && !p.titulo.toLowerCase().includes(textoFiltro)) return false;
        return true;
    });

    if (filtrados.length === 0) {
        container.innerHTML = `
            <article class="hf-card" style="grid-column: 1 / -1; text-align: center; padding: 2.25rem;">
                <h2 style="margin-top: 0;">No hay proyectos para mostrar</h2>
                <p style="color: var(--text-muted); margin-bottom: 1rem;">
                    ${propios.length === 0
                        ? "La cuenta conectada aún no tiene proyectos registrados como ejecutor."
                        : "Ningún proyecto coincide con los filtros seleccionados."}
                </p>
                <a href="./create-project.html" class="hf-btn hf-btn-primary">Crear mi primer proyecto</a>
            </article>
        `;
        return;
    }

    container.innerHTML = filtrados.map((p) => {
        const pctFin = calcularPorcentaje(p.recaudado, p.meta);
        const hActual = p.hitos[p.hitoActual];
        const evaluacion = hActual
            ? puedePresentarEvidencia(p, hActual, p.hitoActual, cuenta, ahora)
            : { permitido: false, esReenvio: false };

        const observacionRechazo = p.hitos
            .map((h, idx) => ({ h, idx }))
            .filter(({ h }) => h.estado === "Rechazado" && h.motivoRechazo);

        const obsHtml = observacionRechazo.length > 0
            ? `<div class="hf-alert hf-alert-danger" style="margin: 0; padding: 0.65rem 0.8rem; font-size: 0.84rem;">
                    <strong>Observación del verificador (Hito ${observacionRechazo[0].idx + 1}):</strong>
                    ${escapeHtml(observacionRechazo[0].h.motivoRechazo)}
               </div>`
            : "";

        const hitoActualInfo = hActual
            ? `<div style="font-size: 0.85rem; color: var(--text-muted);">
                    <strong>Hito actual (${p.hitoActual + 1}/${p.cantidadHitos}):</strong>
                    ${escapeHtml(hActual.entregable)} ·
                    <span class="hf-badge ${hActual.estado === "Rechazado" ? "milestone-rejected" : "milestone-pending"}">
                        ${escapeHtml(ETIQUETAS_ESTADO_HITO[hActual.estado])}
                    </span>
               </div>`
            : "";

        const btnEvidencia = evaluacion.permitido
            ? `<a href="./evidence.html?id=${p.id}&hito=${p.hitoActual}" class="hf-btn hf-btn-primary hf-btn-sm">
                    ${evaluacion.esReenvio ? "Reenviar evidencia" : "Presentar evidencia"}
               </a>`
            : "";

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
                        <span>Financiación: <strong>${formatearMontoToken(p.recaudado)}</strong> / ${formatearMontoToken(p.meta)}</span>
                        <span>${pctFin}%</span>
                    </div>
                    <div class="hf-progress-track">
                        <div class="hf-progress-fill" style="width: ${pctFin}%"></div>
                    </div>
                </div>

                <div style="font-size: 0.86rem; color: var(--text-muted); display: flex; flex-direction: column; gap: 0.3rem;">
                    <div><strong>Pagos realizados:</strong> ${formatearMontoToken(p.pagado)}</div>
                    <div><strong>Hitos:</strong> ${resumenHitosTexto(p.hitos)}</div>
                    ${hitoActualInfo}
                </div>

                ${obsHtml}

                <div class="hf-actions-row">
                    <a href="./project-detail.html?id=${p.id}" class="hf-btn hf-btn-secondary hf-btn-sm">Ver detalle</a>
                    ${btnEvidencia}
                </div>
            </article>
        `;
    }).join("");
}

function mostrarErrorCarga(err) {
    document.getElementById("projects-container").innerHTML = `
        <div class="hf-alert hf-alert-danger" style="grid-column: 1 / -1;">${escapeHtml(err.message)}</div>
    `;
}

async function refrescar() {
    try {
        await renderizarDashboard();
    } catch (err) {
        mostrarErrorCarga(err);
    }
}

async function init() {
    const headerRoot = document.getElementById("hf-header-root");
    await renderizarHeader(headerRoot, {
        paginaActiva: "dashboard",
        onCambioCuenta: () => refrescar()
    });

    document.getElementById("filter-estado").addEventListener("change", refrescar);
    document.getElementById("filter-busqueda").addEventListener("input", refrescar);
    const btnReset = document.getElementById("btn-reset-mock");
    // Solo existe en el modo simulación.
    btnReset.hidden = !api.simulacion;
    btnReset.addEventListener("click", async () => {
        if (!api.simulacion) return;
        await api.simulacion.reiniciar();
        await renderizarHeader(headerRoot, {
            paginaActiva: "dashboard",
            onCambioCuenta: () => refrescar()
        });
        await refrescar();
    });

    await refrescar();
}

init();

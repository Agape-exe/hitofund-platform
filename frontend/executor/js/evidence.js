import { api, comoHitoFundError, ETIQUETAS_ESTADO_HITO } from "../../shared/api/index.js";
import { calcularHashDetallado, validarTamanoArchivo } from "../../shared/evidence/hash.js";
import { formatearMontoToken } from "../../shared/evidence/money.js";
import {
    puedePresentarEvidencia,
    validarEnlaceDrive,
    esHashBytes32Valido
} from "../../shared/evidence/validation.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { renderizarHeader } from "../../shared/navigation/header.js";
import {
    CLASES_ESTADO_HITO,
    ahoraCadena,
    obtenerProyectoConHitos,
    cargarMetadatos,
    enlaceTransaccion
} from "./interfaz-ejecutor.js";

let proyectoActual = null;
let indiceHitoActual = 0;
let hashCalculado = null;

function setBanner(tipo, html) {
    const el = document.getElementById("ev-status-banner");
    el.className = `hf-alert hf-alert-${tipo}`;
    el.innerHTML = html;
    el.hidden = false;
}

async function cargarContexto() {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get("id"));
    const bannerEl = document.getElementById("ev-status-banner");
    const formEl = document.getElementById("evidence-form");
    const contextEl = document.getElementById("ev-context-card");

    if (!id || Number.isNaN(id)) {
        setBanner("danger", "Falta el identificador de proyecto <code>?id=</code>.");
        formEl.hidden = true;
        return;
    }

    try {
        proyectoActual = await obtenerProyectoConHitos(id);
    } catch (err) {
        console.error("[HitoFund]", err);
        setBanner("danger", escapeHtml(comoHitoFundError(err).mensaje));
        formEl.hidden = true;
        return;
    }

    document.getElementById("btn-back-detail").href = `./project-detail.html?id=${proyectoActual.id}`;

    const hitoParam = params.get("hito");
    indiceHitoActual = hitoParam !== null && !Number.isNaN(Number(hitoParam))
        ? Number(hitoParam)
        : proyectoActual.hitoActual;

    const hito = proyectoActual.hitos[indiceHitoActual];
    if (!hito) {
        setBanner("danger", "El hito solicitado no existe en este proyecto.");
        formEl.hidden = true;
        return;
    }

    const cuenta = await api.obtenerCuenta();
    const evaluacion = puedePresentarEvidencia(proyectoActual, hito, indiceHitoActual, cuenta, await ahoraCadena());
    // El criterio no está en el contrato: sale del JSON de metadatos si su SHA-256 coincide.
    const metadatos = await cargarMetadatos(proyectoActual);
    const criterio = metadatos?.criterios[indiceHitoActual];

    contextEl.innerHTML = `
        <h2 class="hf-section-title">Proyecto #${proyectoActual.id}: ${escapeHtml(proyectoActual.titulo)}</h2>
        <div class="hf-form-grid" style="font-size: 0.9rem;">
            <div><strong>Hito:</strong> #${indiceHitoActual + 1} de ${proyectoActual.cantidadHitos} — ${escapeHtml(hito.entregable)}</div>
            <div><strong>Monto a liberar si se aprueba:</strong> ${formatearMontoToken(hito.monto)}</div>
            <div>
                <strong>Estado del hito:</strong>
                <span class="hf-badge ${CLASES_ESTADO_HITO[hito.estado]}">${escapeHtml(ETIQUETAS_ESTADO_HITO[hito.estado])}</span>
            </div>
            <div><strong>Fecha límite:</strong> ${new Date(Number(hito.fechaLimite) * 1000).toLocaleString("es-PE")}</div>
            <div class="hf-field-full"><strong>Criterio de aceptación:</strong> ${escapeHtml(criterio || "Ver metadatos")}</div>
        </div>
        ${hito.estado === "Rechazado" && hito.motivoRechazo ? `
            <div class="hf-alert hf-alert-danger" style="margin-top: 0.9rem; margin-bottom: 0;">
                <strong>Observación del verificador (motivo del rechazo anterior):</strong><br>
                ${escapeHtml(hito.motivoRechazo)}
            </div>
        ` : ""}
    `;

    const btnSubmit = document.getElementById("btn-submit-evidence");
    if (!evaluacion.permitido) {
        setBanner("warning", `<strong>Operación bloqueada:</strong> ${escapeHtml(evaluacion.motivo)}`);
        btnSubmit.disabled = true;
        document.getElementById("ev-file").disabled = true;
        document.getElementById("ev-drive-url").disabled = true;
    } else {
        bannerEl.hidden = true;
        btnSubmit.disabled = false;
        document.getElementById("ev-file").disabled = false;
        document.getElementById("ev-drive-url").disabled = false;
        btnSubmit.textContent = evaluacion.esReenvio ? "Reenviar evidencia" : "Presentar evidencia";
    }
}

async function manejarSeleccionArchivo(e) {
    const errEl = document.getElementById("err-file");
    const boxEl = document.getElementById("ev-hash-box");
    errEl.textContent = "";
    hashCalculado = null;

    const archivo = e.target.files && e.target.files[0];
    if (!archivo) {
        boxEl.hidden = true;
        return;
    }

    const tamanoCheck = validarTamanoArchivo(archivo);
    if (!tamanoCheck.valido) {
        boxEl.hidden = true;
        errEl.textContent = tamanoCheck.motivo;
        return;
    }

    try {
        const res = await calcularHashDetallado(archivo);
        hashCalculado = res.hash;
        document.getElementById("ev-hash-value").textContent = res.hash;
        const mbTexto = (res.tamanoBytes / (1024 * 1024)).toFixed(2);
        document.getElementById("ev-file-meta").textContent =
            `Archivo: ${archivo.name} · ${res.tamanoBytes.toLocaleString("es-PE")} bytes (${mbTexto} MiB)` +
            (res.vacio ? " (ADVERTENCIA: el archivo está vacío, 0 bytes)" : "");
        boxEl.className = res.vacio ? "hf-alert hf-alert-warning" : "hf-alert hf-alert-success";
        boxEl.hidden = false;
    } catch (err) {
        console.error("[HitoFund]", err);
        hashCalculado = null;
        boxEl.hidden = true;
        errEl.textContent = comoHitoFundError(err).mensaje;
    }
}

function sincronizarEnlaceDrive() {
    const input = document.getElementById("ev-drive-url");
    const link = document.getElementById("ev-open-drive");
    const errUrl = document.getElementById("err-url");
    const url = input.value.trim();
    const res = validarEnlaceDrive(url);
    if (res.valido) {
        link.href = url;
        link.removeAttribute("aria-disabled");
        errUrl.textContent = res.advertencia || "";
        errUrl.style.color = res.advertencia ? "var(--warning)" : "";
    } else {
        link.href = "#";
        link.setAttribute("aria-disabled", "true");
        errUrl.textContent = "";
        errUrl.style.color = "";
    }
}

async function manejarEnvioEvidencia(e) {
    e.preventDefault();
    document.getElementById("err-file").textContent = "";
    document.getElementById("err-url").textContent = "";

    const cuenta = await api.obtenerCuenta();
    const hito = proyectoActual?.hitos?.[indiceHitoActual];
    const evaluacion = puedePresentarEvidencia(proyectoActual, hito, indiceHitoActual, cuenta, await ahoraCadena());
    if (!evaluacion.permitido) {
        setBanner("danger", escapeHtml(evaluacion.motivo));
        return;
    }

    if (!esHashBytes32Valido(hashCalculado)) {
        document.getElementById("err-file").textContent = "Selecciona un archivo válido para calcular su SHA-256.";
        return;
    }

    const enlace = document.getElementById("ev-drive-url").value.trim();
    const resEnlace = validarEnlaceDrive(enlace);
    if (!resEnlace.valido) {
        document.getElementById("err-url").textContent = resEnlace.motivo;
        return;
    }

    const confirmar = window.confirm(
        `¿Confirmas ${evaluacion.esReenvio ? "reenviar" : "presentar"} la evidencia del Hito #${indiceHitoActual + 1}?\n` +
        `Hash SHA-256: ${hashCalculado}` +
        (resEnlace.advertencia ? `\n\nAVISO: ${resEnlace.advertencia}` : "")
    );
    if (!confirmar) return;

    const btn = document.getElementById("btn-submit-evidence");
    const textoPrevio = btn.textContent;
    btn.disabled = true;
    btn.innerHTML = `<span class="hf-spinner"></span> Esperando confirmación...`;

    try {
        const res = await api.presentarEvidencia(proyectoActual.id, indiceHitoActual, enlace, hashCalculado, {
            alEnviar: (hash) => {
                const urlTx = enlaceTransaccion(hash);
                setBanner(
                    "info",
                    `<strong>Transacción enviada — pendiente de confirmación...</strong><br>` +
                    `Hash: <span class="hf-mono">${escapeHtml(hash)}</span>` +
                    (urlTx ? ` · <a href="${escapeHtml(urlTx)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>` : "")
                );
            }
        });
        const evento = res.eventos.find((ev) => ev.nombre === "EvidenciaPresentada");
        const receipt = document.getElementById("ev-receipt");
        receipt.hidden = false;
        receipt.innerHTML = `
            <strong>¡Evidencia registrada en estado En revisión!</strong><br>
            Intento #${evento?.datos.intento || 1} · Transacción: <span class="hf-mono">${escapeHtml(res.hash)}</span><br>
            <div class="hf-actions-row" style="margin-top: 0.7rem;">
                <a class="hf-btn hf-btn-primary hf-btn-sm" href="./project-detail.html?id=${proyectoActual.id}">Ver detalle del proyecto</a>
                ${res.enlaceExplorador ? `<a class="hf-btn hf-btn-secondary hf-btn-sm" href="${escapeHtml(res.enlaceExplorador)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>` : ""}
            </div>
        `;
        await cargarContexto();
    } catch (err) {
        console.error("[HitoFund]", err);
        setBanner("danger", escapeHtml(comoHitoFundError(err).mensaje));
        btn.disabled = false;
        btn.textContent = textoPrevio;
    }
}

async function init() {
    const headerRoot = document.getElementById("hf-header-root");
    await renderizarHeader(headerRoot, {
        paginaActiva: "evidence",
        onCambioCuenta: () => cargarContexto()
    });

    document.getElementById("ev-file").addEventListener("change", manejarSeleccionArchivo);
    document.getElementById("ev-drive-url").addEventListener("input", sincronizarEnlaceDrive);
    document.getElementById("evidence-form").addEventListener("submit", manejarEnvioEvidencia);

    await cargarContexto();
}

init();

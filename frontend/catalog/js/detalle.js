/**
 * Detalle público de un proyecto (frontend/catalog/project-detail.html?id=N).
 * Muestra meta, avance, saldo custodiado, hitos, plazos, verificador, aportes y movimientos.
 * Desde aquí el financiador va a aportar, resuelve una financiación vencida o retira su reembolso.
 */

import { api, formatearDuracion, acortarDireccion, mismaDireccion, ETIQUETAS_ESTADO_HITO } from "../../shared/api/index.js";
import { montarCabecera } from "../../shared/navigation/nav-financiador.js";
import {
    ahoraCadena,
    cargarMetadatos,
    enlaceTransaccion,
    obtenerProyectoConHitos,
    obtenerTransacciones,
    ETIQUETAS_ROL
} from "../../executor/js/interfaz-ejecutor.js";
import {
    CLASES_ESTADO_HITO,
    CLASES_ESTADO_PROYECTO,
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    escapeHtml,
    formatearFecha,
    formatearMontoToken,
    mensajeError,
    porcentaje,
    restanteParaMeta,
    saldoCustodiado,
    textoPlazo,
    urlSegura
} from "./comun.js";

const idProyecto = Number(new URLSearchParams(location.search).get("id"));
const elTitulo = document.getElementById("detalle-titulo");
const elSubtitulo = document.getElementById("detalle-subtitulo");
const elAlerta = document.getElementById("detalle-alerta");
const elContenido = document.getElementById("detalle-contenido");

function avisar(tipo, texto) {
    elAlerta.className = `hf-alert hf-alert-${tipo}`;
    elAlerta.textContent = texto;
    elAlerta.hidden = !texto;
}

function filaHito(h, i, p, metadatos) {
    const criterio = metadatos?.criterios?.[i] || "";
    const enlace = urlSegura(h.evidenciaURI);
    const evidencia = enlace
        ? `<a href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Ver evidencia</a>
           <div class="hf-mono hf-small hf-muted" title="${escapeHtml(h.evidenciaHash)}">SHA-256 ${escapeHtml(h.evidenciaHash.slice(0, 10))}…</div>`
        : `<span class="hf-muted">Sin evidencia</span>`;
    const motivo = h.estado === "Rechazado" && h.motivoRechazo
        ? `<div class="hf-small" style="color: var(--danger);">Motivo del rechazo: ${escapeHtml(h.motivoRechazo)}</div>`
        : "";
    const actual = i === p.hitoActual && p.estado === "EnEjecucion" ? " <strong>(actual)</strong>" : "";
    return `
        <tr>
            <td>${i + 1}${actual}</td>
            <td>
                <strong>${escapeHtml(h.entregable)}</strong>
                ${criterio ? `<div class="hf-small hf-muted">Criterio: ${escapeHtml(criterio)}</div>` : ""}
                ${motivo}
            </td>
            <td class="hf-nowrap hf-right">${formatearMontoToken(h.monto)}</td>
            <td class="hf-nowrap">${escapeHtml(formatearFecha(h.fechaLimite))}</td>
            <td><span class="hf-badge ${CLASES_ESTADO_HITO[h.estado] || ""}">${escapeHtml(ETIQUETAS_ESTADO_HITO[h.estado] || h.estado)}</span></td>
            <td>${evidencia}</td>
        </tr>`;
}

function filaMovimiento(m) {
    const enlace = enlaceTransaccion(m.hash);
    const comprobante = enlace
        ? `<a href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>`
        : `<span class="hf-muted hf-small" title="${escapeHtml(m.hash)}">Simulada</span>`;
    return `
        <tr>
            <td class="hf-nowrap">${escapeHtml(formatearFecha(m.fecha))}</td>
            <td>${escapeHtml(m.detalle)}</td>
            <td>${comprobante}</td>
        </tr>`;
}

function bloqueAcciones({ p, rol, ahora, miAporte, reembolso }) {
    const botones = [];
    const notas = [];

    if (p.estado === "Financiando") {
        if (ahora <= p.fechaLimiteFinanciacion) {
            if (rol === "ejecutor" || rol === "verificador") {
                notas.push(`Eres ${ETIQUETAS_ROL[rol].toLowerCase()} de este proyecto: no puedes aportar.`);
            } else if (restanteParaMeta(p) === 0n) {
                notas.push("La meta ya está completa.");
            } else {
                botones.push(`<a class="hf-btn hf-btn-primary" href="../funder/contribute.html?id=${p.id}">Aportar a este proyecto</a>`);
            }
        } else {
            notas.push("El plazo de financiación venció sin llegar a la meta. Cualquiera puede cerrarla para habilitar los reembolsos.");
            botones.push(`<button type="button" class="hf-btn hf-btn-secondary" data-accion="resolver">Cerrar financiación vencida</button>`);
        }
    }

    if (reembolso > 0n) {
        botones.push(`<button type="button" class="hf-btn hf-btn-primary" data-accion="reembolso">Retirar mi reembolso (${formatearMontoToken(reembolso)})</button>`);
    } else if (miAporte > 0n && (p.estado === "Cancelado" || p.estado === "Fallido")) {
        notas.push("Ya retiraste tu reembolso.");
    }

    if (botones.length === 0 && notas.length === 0) return "";
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Acciones</h2>
            ${notas.map((n) => `<p class="hf-small hf-muted">${escapeHtml(n)}</p>`).join("")}
            <div class="hf-inline-actions">${botones.join("")}</div>
        </section>`;
}

async function dibujar() {
    if (!Number.isInteger(idProyecto) || idProyecto <= 0) {
        elTitulo.textContent = "Proyecto no encontrado";
        avisar("danger", "El número del proyecto falta o no es válido. Vuelve al catálogo y elige uno.");
        return;
    }

    let p;
    try {
        p = await obtenerProyectoConHitos(idProyecto);
    } catch (error) {
        elTitulo.textContent = "Proyecto no encontrado";
        avisar("danger", mensajeError(error));
        elContenido.innerHTML = "";
        return;
    }
    avisar("info", "");

    const cuenta = await api.obtenerCuenta().catch(() => null);
    const [ahora, rol, aportes, metadatos, movimientos] = await Promise.all([
        ahoraCadena(),
        api.obtenerRol(p.id).catch(() => "visitante"),
        api.obtenerAportes(p.id).catch(() => []),
        cargarMetadatos(p).catch(() => null),
        obtenerTransacciones(p.id).catch(() => [])
    ]);
    const miAporte = cuenta
        ? BigInt(aportes.find((a) => mismaDireccion(a.direccion, cuenta))?.monto ?? 0)
        : 0n;
    const reembolso = cuenta ? await api.reembolsoDisponible(p.id).catch(() => 0n) : 0n;

    document.title = `${p.titulo} · HitoFund`;
    elTitulo.textContent = p.titulo;
    elSubtitulo.innerHTML = `
        <span class="hf-badge hf-badge-category">${escapeHtml(ETIQUETAS_CATEGORIA[p.categoria] || "General")}</span>
        <span class="hf-badge ${CLASES_ESTADO_PROYECTO[p.estado] || "status-void"}">${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[p.estado] || p.estado)}</span>
        <span class="hf-muted">ID #${p.id}</span>
        ${cuenta ? `<span class="hf-muted">· Tu rol: <strong>${escapeHtml(ETIQUETAS_ROL[rol] || rol)}</strong></span>` : ""}`;

    const pct = porcentaje(p.recaudado, p.meta);
    const ejecutor = metadatos?.ejecutorNombre
        ? `${escapeHtml(metadatos.ejecutorNombre)}${metadatos.ejecutorOrganizacion ? ` · ${escapeHtml(metadatos.ejecutorOrganizacion)}` : ""}<div class="hf-mono hf-small hf-muted">${escapeHtml(p.ejecutor)}</div>`
        : `<span class="hf-mono">${escapeHtml(p.ejecutor)}</span>`;
    const aportesFilas = aportes.length === 0
        ? `<p class="hf-small hf-muted">Todavía no hay aportes.</p>`
        : `<div class="hf-table-wrap"><table class="hf-table"><thead><tr><th>Aportante</th><th class="hf-right">Monto</th></tr></thead><tbody>
            ${aportes.map((a) => `<tr><td class="hf-mono">${escapeHtml(acortarDireccion(a.direccion))}${cuenta && mismaDireccion(a.direccion, cuenta) ? " <strong>(tú)</strong>" : ""}</td><td class="hf-right">${formatearMontoToken(a.monto)}${a.reembolsado ? ' <span class="hf-small hf-muted">(reembolsado)</span>' : ""}</td></tr>`).join("")}
           </tbody></table></div>`;

    elContenido.innerHTML = `
        <div class="hf-detail-grid">
            <div class="hf-stack">
                <section class="hf-card">
                    <div class="hf-progress-wrap">
                        <div class="hf-progress-labels">
                            <span>Recaudado: <strong>${formatearMontoToken(p.recaudado)}</strong> de ${formatearMontoToken(p.meta)}</span>
                            <span>${pct}%</span>
                        </div>
                        <div class="hf-progress-track"><div class="hf-progress-fill" style="width: ${pct}%"></div></div>
                    </div>
                    <dl class="hf-dl" style="margin-top: 1rem;">
                        <dt>Falta para la meta</dt><dd>${formatearMontoToken(restanteParaMeta(p))}</dd>
                        <dt>Saldo custodiado</dt><dd>${formatearMontoToken(saldoCustodiado(p))}</dd>
                        <dt>Pagado al ejecutor</dt><dd>${formatearMontoToken(p.pagado)}</dd>
                        ${miAporte > 0n ? `<dt>Tu aporte</dt><dd><strong>${formatearMontoToken(miAporte)}</strong></dd>` : ""}
                    </dl>
                </section>

                ${metadatos?.descripcion ? `<section class="hf-card"><h2 class="hf-section-title" style="margin-top: 0;">Descripción</h2><p style="margin: 0;">${escapeHtml(metadatos.descripcion)}</p></section>` : ""}

                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Hitos y pagos (${p.cantidadHitos})</h2>
                    <div class="hf-table-wrap"><table class="hf-table">
                        <thead><tr><th>#</th><th>Entregable</th><th class="hf-right">Pago</th><th>Fecha límite</th><th>Estado</th><th>Evidencia</th></tr></thead>
                        <tbody>${p.hitos.map((h, i) => filaHito(h, i, p, metadatos)).join("")}</tbody>
                    </table></div>
                </section>

                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Movimientos</h2>
                    ${movimientos.length === 0
                        ? `<p class="hf-small hf-muted">Sin movimientos registrados.</p>`
                        : `<div class="hf-table-wrap"><table class="hf-table"><thead><tr><th>Fecha</th><th>Detalle</th><th>Comprobante</th></tr></thead><tbody>${movimientos.map(filaMovimiento).join("")}</tbody></table></div>`}
                </section>
            </div>

            <div class="hf-stack">
                ${bloqueAcciones({ p, rol, ahora, miAporte, reembolso })}
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Responsables</h2>
                    <dl class="hf-dl">
                        <dt>Ejecutor</dt><dd>${ejecutor}</dd>
                        <dt>Verificador</dt><dd class="hf-mono">${escapeHtml(p.verificador)}</dd>
                    </dl>
                </section>
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Plazos</h2>
                    <dl class="hf-dl">
                        <dt>Financiación hasta</dt>
                        <dd>${escapeHtml(formatearFecha(p.fechaLimiteFinanciacion))}
                            ${p.estado === "Financiando" ? `<div class="hf-small hf-muted">${escapeHtml(textoPlazo(p.fechaLimiteFinanciacion, ahora))}</div>` : ""}</dd>
                        <dt>Revisión de cada hito</dt><dd>${escapeHtml(formatearDuracion(p.plazoRevision))}</dd>
                        <dt>Creado</dt><dd>${escapeHtml(formatearFecha(p.creadoEn))}</dd>
                    </dl>
                </section>
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Aportes (${aportes.length})</h2>
                    ${aportesFilas}
                </section>
            </div>
        </div>`;

    conectarAcciones(p);
}

function conectarAcciones(p) {
    elContenido.querySelectorAll("[data-accion]").forEach((boton) => {
        boton.addEventListener("click", async () => {
            const accion = boton.dataset.accion;
            boton.disabled = true;
            avisar("info", "Confirma la operación en tu billetera...");
            try {
                let exito = "";
                if (accion === "reembolso") {
                    const r = await api.retirarReembolso(p.id, { alEnviar: () => avisar("info", "Transacción enviada. Esperando confirmación...") });
                    exito = `Reembolso retirado: ${formatearMontoToken(r.monto)}.`;
                } else if (accion === "resolver") {
                    await api.resolverFinanciacionVencida(p.id, { alEnviar: () => avisar("info", "Transacción enviada. Esperando confirmación...") });
                    exito = "La financiación se cerró. Los aportantes ya pueden retirar su reembolso.";
                }
                await dibujar();      // redibuja con los datos nuevos (esto limpia el aviso)
                avisar("success", exito);
            } catch (error) {
                avisar("danger", mensajeError(error));
                boton.disabled = false;
            }
        });
    });
}

// La cabecera avisa (onCambioCuenta) cuando cambia la cuenta, la red o los datos.
await montarCabecera({ activa: "catalogo", onCambioCuenta: dibujar });
await dibujar();

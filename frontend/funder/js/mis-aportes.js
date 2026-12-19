/**
 * Panel "Mis aportes" del financiador (frontend/funder/index.html).
 * Muestra los proyectos que la cuenta conectada financió, su estado, el saldo por recuperar y
 * el historial de transacciones. Las acciones (cancelar, reembolsar) solo se ofrecen cuando
 * corresponden; el contrato es quien valida las condiciones finales.
 */

import { api, mismaDireccion } from "../../shared/api/index.js";
import { sumarMontos } from "../../shared/evidence/money.js";
import { montarCabecera } from "../../shared/navigation/nav-financiador.js";
import { enlaceTransaccion } from "../../executor/js/interfaz-ejecutor.js";
import {
    escapeHtml,
    formatearFecha,
    formatearMontoToken,
    mensajeError,
    tarjetaProyecto
} from "../../catalog/js/comun.js";

const elIdentidad = document.getElementById("aportes-identidad");
const elSinBilletera = document.getElementById("aportes-sin-billetera");
const elAlerta = document.getElementById("aportes-alerta");
const elLista = document.getElementById("aportes-lista");
const elHistorial = document.getElementById("aportes-historial");

function avisar(tipo, texto) {
    elAlerta.className = `hf-alert hf-alert-${tipo}`;
    elAlerta.textContent = texto;
    elAlerta.hidden = !texto;
}

/** Texto de un evento del historial que le importa al financiador. */
function describir(ev) {
    const d = ev.datos || {};
    if (ev.nombre === "AporteRealizado") return `Aporte de ${formatearMontoToken(d.monto)}`;
    if (ev.nombre === "ReembolsoRetirado") return `Reembolso retirado: ${formatearMontoToken(d.monto)}`;
    return ev.nombre;
}

function tablaHistorial(eventos, titulos) {
    if (eventos.length === 0) {
        return `<p class="hf-small hf-muted" style="margin: 0;">Todavía no hay transacciones para mostrar.</p>`;
    }
    const filas = eventos.map((ev) => {
        const enlace = enlaceTransaccion(ev.hashTx);
        const comprobante = enlace
            ? `<a href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>`
            : `<span class="hf-muted hf-small" title="${escapeHtml(ev.hashTx)}">Simulada</span>`;
        return `
            <tr>
                <td class="hf-nowrap">${escapeHtml(formatearFecha(ev.timestamp))}</td>
                <td><a href="../catalog/project-detail.html?id=${ev.idProyecto}">${escapeHtml(titulos.get(ev.idProyecto) || `Proyecto #${ev.idProyecto}`)}</a></td>
                <td>${escapeHtml(describir(ev))}</td>
                <td>${comprobante}</td>
            </tr>`;
    }).join("");
    return `<div class="hf-table-wrap"><table class="hf-table">
        <thead><tr><th>Fecha</th><th>Proyecto</th><th>Operación</th><th>Comprobante</th></tr></thead>
        <tbody>${filas}</tbody></table></div>`;
}

function ponerKpis({ proyectos, aportado, recuperar, saldo, subtitulo }) {
    document.getElementById("kpi-proyectos").textContent = String(proyectos);
    document.getElementById("kpi-proyectos-sub").textContent = subtitulo;
    document.getElementById("kpi-aportado").textContent = formatearMontoToken(aportado);
    document.getElementById("kpi-recuperar").textContent = formatearMontoToken(recuperar);
    document.getElementById("kpi-saldo").textContent = saldo;
}

async function dibujar() {
    const cuenta = await api.obtenerCuenta().catch(() => null);

    if (!cuenta) {
        elIdentidad.textContent = "Conecta tu billetera para ver los proyectos que financiaste.";
        elSinBilletera.hidden = false;
        elLista.innerHTML = "";
        elHistorial.innerHTML = `<p class="hf-small hf-muted" style="margin: 0;">Conecta tu billetera para ver tu historial.</p>`;
        ponerKpis({ proyectos: 0, aportado: 0n, recuperar: 0n, saldo: "—", subtitulo: "\u00a0" });
        return;
    }
    elSinBilletera.hidden = true;
    elIdentidad.innerHTML = `Financiador conectado: <span class="hf-mono">${escapeHtml(cuenta)}</span>`;

    let propios;
    try {
        const { comoAportante } = await api.misProyectos();
        propios = await Promise.all(comoAportante.map(async (p) => {
            const [aportes, reembolso, vencido] = await Promise.all([
                api.obtenerAportes(p.id),
                api.reembolsoDisponible(p.id),
                api.hayVencimiento(p.id)
            ]);
            const mio = BigInt(aportes.find((a) => mismaDireccion(a.direccion, cuenta))?.monto ?? 0);
            return { ...p, miAporte: mio, reembolso, vencido };
        }));
    } catch (error) {
        elLista.innerHTML = "";
        avisar("danger", `No se pudieron leer tus aportes: ${mensajeError(error)}`);
        return;
    }

    const saldo = await api.obtenerSaldoToken().then(formatearMontoToken).catch(() => "—");
    const porRecuperar = sumarMontos(propios.map((p) => p.reembolso));
    const enCurso = propios.filter((p) => p.estado === "Financiando" || p.estado === "EnEjecucion").length;
    ponerKpis({
        proyectos: propios.length,
        aportado: sumarMontos(propios.map((p) => p.miAporte)),
        recuperar: porRecuperar,
        saldo,
        subtitulo: `${enCurso} en curso`
    });

    if (propios.length === 0) {
        elLista.innerHTML = `
            <article class="hf-card" style="grid-column: 1 / -1; text-align: center; padding: 2.25rem;">
                <h2 style="margin-top: 0;">Aún no financiaste ningún proyecto</h2>
                <p class="hf-muted">Explora el catálogo y apoya el que más te guste.</p>
                <a href="../catalog/index.html" class="hf-btn hf-btn-primary">Ver proyectos</a>
            </article>`;
    } else {
        elLista.innerHTML = propios.map((p) => tarjetaProyecto(p, {
            href: `../catalog/project-detail.html?id=${p.id}`,
            extra: bloqueMio(p)
        })).join("");
        conectarAcciones();
    }

    // Historial: solo los eventos de aporte y reembolso de ESTA cuenta.
    const titulos = new Map(propios.map((p) => [p.id, p.titulo]));
    try {
        const eventos = (await api.obtenerHistorial({ cuenta }))
            .filter((ev) => ev.contrato === "HitoFund" && ["AporteRealizado", "ReembolsoRetirado"].includes(ev.nombre))
            .filter((ev) => mismaDireccion(ev.datos?.aportante, cuenta))
            .reverse();
        elHistorial.innerHTML = tablaHistorial(eventos, titulos);
    } catch (error) {
        elHistorial.innerHTML = `<p class="hf-small" style="color: var(--danger); margin: 0;">No se pudo leer el historial: ${escapeHtml(mensajeError(error))}</p>`;
    }
}

/** Mi aporte en el proyecto y las acciones que hoy tienen sentido. */
function bloqueMio(p) {
    const acciones = [];
    const notas = [];

    if (p.estado === "Financiando") {
        acciones.push(`<a class="hf-btn hf-btn-primary hf-btn-sm" href="./contribute.html?id=${p.id}">Aportar más</a>`);
    }
    if (p.reembolso > 0n) {
        acciones.push(`<button type="button" class="hf-btn hf-btn-primary hf-btn-sm" data-accion="reembolso" data-id="${p.id}">Retirar ${formatearMontoToken(p.reembolso)}</button>`);
    } else if ((p.estado === "Cancelado" || p.estado === "Fallido") && p.miAporte > 0n) {
        notas.push("Ya retiraste tu reembolso.");
    }
    if (p.estado === "EnEjecucion") {
        if (p.vencido) {
            acciones.push(`<button type="button" class="hf-btn hf-btn-danger hf-btn-sm" data-accion="cancelar" data-id="${p.id}">Cancelar proyecto</button>`);
            notas.push("El hito actual o su revisión venció: puedes cancelar y recuperar el saldo no pagado.");
        } else {
            notas.push("Cancelar no está disponible mientras el hito o su revisión sigan vigentes.");
        }
    }

    return `
        <div style="border-top: 1px solid var(--border); padding-top: 0.7rem;">
            <div><strong>Mi aporte:</strong> ${formatearMontoToken(p.miAporte)}</div>
            ${notas.map((n) => `<div class="hf-small hf-muted">${escapeHtml(n)}</div>`).join("")}
            ${acciones.length ? `<div class="hf-inline-actions" style="margin-top: 0.5rem;">${acciones.join("")}</div>` : ""}
        </div>`;
}

function conectarAcciones() {
    elLista.querySelectorAll("[data-accion]").forEach((boton) => {
        boton.addEventListener("click", async () => {
            const id = Number(boton.dataset.id);
            boton.disabled = true;
            avisar("info", "Confirma la operación en tu billetera...");
            const opciones = { alEnviar: () => avisar("info", "Transacción enviada. Esperando confirmación...") };
            try {
                let exito = "";
                if (boton.dataset.accion === "reembolso") {
                    const r = await api.retirarReembolso(id, opciones);
                    exito = `Reembolso retirado: ${formatearMontoToken(r.monto)}.`;
                } else {
                    await api.cancelar(id, opciones);
                    exito = "El proyecto se canceló. Ya puedes retirar tu reembolso.";
                }
                await dibujar();
                avisar("success", exito);
            } catch (error) {
                avisar("danger", mensajeError(error));
                boton.disabled = false;
            }
        });
    });
}

// La cabecera avisa (onCambioCuenta) cuando cambia la cuenta, la red o los datos.
await montarCabecera({ activa: "aportes", onCambioCuenta: dibujar });
await dibujar();

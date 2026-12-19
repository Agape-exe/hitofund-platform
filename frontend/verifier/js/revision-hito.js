/**
 * Revisión de un hito (frontend/verifier/review.html?id=N): datos de la entrega, comprobación
 * de integridad del archivo y aprobación o rechazo. Las reglas están en revision.js.
 */

import { api, comoHitoFundError, formatearDuracion } from "../../shared/api/index.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { cargarMetadatos, obtenerProyectoConHitos } from "../../executor/js/interfaz-ejecutor.js";
import { formatearFecha, formatearMontoToken, mensajeError, textoPlazo, urlSegura } from "../../catalog/js/comun.js";
import {
    aprobarRevision,
    cancelarPorVencimiento,
    comprobarIntegridad,
    criterioVerificado,
    estadoRevision,
    faltaParaAprobar,
    instantanea,
    motivoValido,
    puedeCancelarPorVencimiento,
    rechazarRevision
} from "./revision.js";
import { montarCabeceraVerificador, pintarEstado, revisarAcceso } from "./comun-verificador.js";

const idProyecto = Number(new URLSearchParams(location.search).get("id"));
const elVolver = document.getElementById("revision-volver");
const elTitulo = document.getElementById("revision-titulo");
const elSubtitulo = document.getElementById("revision-subtitulo");
const elResultado = document.getElementById("revision-resultado");
const elContenido = document.getElementById("revision-contenido");

const formularioVacio = () => ({
    archivo: null, // { nombre, hash, coincide } o { nombre, error }
    revisoCriterio: false,
    aceptaSinCriterio: false,
    confirmando: false,
    motivo: "",
    errorMotivo: ""
});

/** Entrega en pantalla; lo que el verificador ya marcó sobre ella sobrevive al redibujo. */
let entrega = null;
let formulario = formularioVacio();
let pendiente = null;
let resultado = null;
let lectura = 0;
let seleccion = 0;
/** Cancelación por vencimiento en pantalla: { cuenta, proyecto }, o null si no corresponde. */
let cancelable = null;
/** Cuenta que pulsó "Cancelar proyecto" y todavía no confirma. */
let confirmaCancelar = null;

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
    const detalle = r.detalle
        ? `<div style="margin-top: 0.35rem; word-break: break-word; white-space: pre-wrap;">${escapeHtml(r.detalle)}</div>`
        : "";
    elResultado.innerHTML = `<strong>${escapeHtml(r.texto)}</strong>${detalle}${comprobante}`;
}

function pintarAviso(titulo, texto, extra = "") {
    elContenido.innerHTML = `
        <section class="hf-card" style="text-align: center; padding: 2.25rem;">
            <h2 style="margin-top: 0;">${escapeHtml(titulo)}</h2>
            <p class="hf-muted">${escapeHtml(texto)}</p>
            ${extra}
        </section>`;
}

function bloqueHito() {
    const { proyecto: p, hito, indice, limite, ahora, criterio } = entrega;
    const url = urlSegura(hito.evidenciaURI);
    const enlace = url
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Abrir la evidencia</a>
           <div class="hf-small hf-muted" style="word-break: break-all;">${escapeHtml(url)}</div>`
        : `<span class="hf-muted">El enlace registrado no es una dirección web válida:</span>
           <div class="hf-mono">${escapeHtml(hito.evidenciaURI)}</div>`;
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Hito ${indice + 1} de ${p.cantidadHitos}</h2>
            <dl class="hf-dl">
                <dt>Entregable</dt><dd><strong>${escapeHtml(hito.entregable)}</strong></dd>
                <dt>Criterio de aceptación</dt>
                <dd>${criterio ? escapeHtml(criterio) : `<span class="hf-muted">No verificado</span>`}</dd>
                <dt>Monto</dt><dd><strong>${formatearMontoToken(hito.monto)}</strong></dd>
                <dt>Evidencia</dt><dd>${enlace}</dd>
                <dt>Hash registrado</dt><dd class="hf-mono">${escapeHtml(hito.evidenciaHash)}</dd>
                <dt>Intento</dt><dd>${hito.intentos}</dd>
                <dt>Enviado</dt><dd>${escapeHtml(formatearFecha(hito.fechaEnvio))}</dd>
                <dt>Revisar hasta</dt>
                <dd>${escapeHtml(formatearFecha(limite))}
                    <div class="hf-small hf-muted">${escapeHtml(textoPlazo(limite, ahora))} · plazo de ${escapeHtml(formatearDuracion(p.plazoRevision))}</div></dd>
            </dl>
        </section>
        ${criterio ? "" : `
        <div class="hf-alert hf-alert-warning" style="margin: 0;">
            <strong>Criterios sin verificar.</strong> No se pudo obtener un archivo de metadatos que coincida con el
            hash registrado en el contrato (o no define un criterio para este hito). Pide al ejecutor el archivo original.
        </div>`}`;
}

function textoIntegridad() {
    const a = formulario.archivo;
    if (!a) return `<p class="hf-small hf-muted" style="margin-bottom: 0;">Todavía no seleccionaste el archivo.</p>`;
    const nombre = `<div class="hf-small" style="word-break: break-all;">Archivo: ${escapeHtml(a.nombre)}</div>`;
    if (a.error) {
        return `<div class="hf-alert hf-alert-danger" style="margin: 0.75rem 0 0;"><strong>No se pudo comprobar.</strong> ${escapeHtml(a.error)}${nombre}</div>`;
    }
    if (a.calculando) return `<p class="hf-small" style="margin-bottom: 0;">Calculando el hash…</p>`;
    return `
        <div class="hf-alert hf-alert-${a.coincide ? "success" : "danger"}" style="margin: 0.75rem 0 0;">
            <strong>${a.coincide ? "El archivo coincide con el hash registrado." : "Archivo alterado o distinto del registrado."}</strong>
            ${nombre}
            <div class="hf-small">SHA-256 calculado: <span class="hf-mono">${escapeHtml(a.hash)}</span></div>
        </div>`;
}

function bloqueIntegridad() {
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">Comprobación de integridad</h2>
            <ol class="hf-steps hf-small">
                <li>Abre la evidencia y descarga el archivo (si se muestra en el navegador, guárdalo sin modificarlo).</li>
                <li>Selecciónalo aquí. Se calcula en tu navegador y no se sube a ningún sitio.</li>
            </ol>
            <label class="hf-label" for="revision-archivo">Archivo descargado</label>
            <input type="file" id="revision-archivo" class="hf-input" style="max-width: 100%;">
            <div id="revision-integridad" aria-live="polite">${textoIntegridad()}</div>
            <p class="hf-small hf-muted" style="margin-bottom: 0;">
                Que coincida solo indica que es el mismo archivo que registró el ejecutor: no prueba que su contenido
                sea verdadero ni que cumpla el criterio.
            </p>
        </section>`;
}

function requisitoPendiente() {
    return faltaParaAprobar({
        hashArchivo: formulario.archivo?.hash ?? null,
        hashRegistrado: entrega.hito.evidenciaHash,
        revisoCriterio: formulario.revisoCriterio,
        criterio: entrega.criterio,
        aceptaSinCriterio: formulario.aceptaSinCriterio
    });
}

function textoTransaccion() {
    return !pendiente ? "" : `
        <div class="hf-alert hf-alert-info" style="margin: 0.75rem 0 0;">${pendiente.hash
            ? `Transacción enviada, esperando confirmación: <span class="hf-mono">${escapeHtml(pendiente.hash)}</span>`
            : "Confirma la operación en tu billetera…"}</div>`;
}

/** Botón de cancelar y su confirmación, en la caja #revision-cancelacion (si corresponde). */
function pintarCancelacion() {
    const caja = document.getElementById("revision-cancelacion");
    if (!caja || !cancelable) return;
    const { cuenta, proyecto: p } = cancelable;
    caja.innerHTML = confirmaCancelar === cuenta && !pendiente
        ? `
            <div class="hf-alert hf-alert-info" style="margin: 0.75rem 0 0;">
                <strong>¿Confirmas?</strong> El proyecto se cancelará y los aportantes podrán retirar el saldo no
                pagado (<strong>${formatearMontoToken(p.recaudado - p.pagado)}</strong>). No se puede deshacer.
                <div class="hf-inline-actions" style="margin-top: 0.6rem;">
                    <button type="button" class="hf-btn hf-btn-danger" data-confirmar-cancelacion>Sí, cancelar el proyecto</button>
                    <button type="button" class="hf-btn hf-btn-secondary" data-volver-cancelacion>Volver</button>
                </div>
            </div>`
        : `
            <div class="hf-inline-actions" style="margin-top: 0.75rem; justify-content: center;">
                <button type="button" class="hf-btn hf-btn-danger" data-cancelar ${pendiente ? "disabled" : ""}>Cancelar proyecto</button>
            </div>
            ${textoTransaccion()}`;

    caja.querySelector("[data-cancelar]")?.addEventListener("click", () => {
        confirmaCancelar = cuenta;
        resultado = null;
        pintarResultado(cuenta);
        pintarCancelacion();
    });
    caja.querySelector("[data-volver-cancelacion]")?.addEventListener("click", () => {
        confirmaCancelar = null;
        pintarCancelacion();
    });
    caja.querySelector("[data-confirmar-cancelacion]")?.addEventListener("click", cancelar);
}

function cuerpoDecision() {
    if (entrega.caso === "vencida") {
        return `
            <div class="hf-alert hf-alert-warning" style="margin: 0;">
                <strong>El plazo de revisión venció</strong> (${escapeHtml(formatearFecha(entrega.limite))}).
                El contrato ya no permite aprobar ni rechazar esta entrega. Con la revisión vencida, el ejecutor,
                el verificador o un aportante pueden cancelar el proyecto para que se reembolse el saldo no pagado.
            </div>
            <div id="revision-cancelacion"></div>`;
    }
    const bloqueado = pendiente ? "disabled" : "";
    const falta = requisitoPendiente();
    const casillas = `
        <label class="hf-small" style="display: flex; gap: 0.5rem; align-items: flex-start;">
            <input type="checkbox" data-casilla="revisoCriterio" ${formulario.revisoCriterio ? "checked" : ""} ${bloqueado}>
            <span>Revisé la evidencia contra el criterio de aceptación.</span>
        </label>
        ${entrega.criterio ? "" : `
        <label class="hf-small" style="display: flex; gap: 0.5rem; align-items: flex-start; margin-top: 0.5rem;">
            <input type="checkbox" data-casilla="aceptaSinCriterio" ${formulario.aceptaSinCriterio ? "checked" : ""} ${bloqueado}>
            <span>Entiendo que los criterios no se pudieron verificar y quiero aprobar de todos modos.</span>
        </label>`}`;

    const aprobar = formulario.confirmando && !falta && !pendiente
        ? `
            <div class="hf-alert hf-alert-info" style="margin: 0.75rem 0 0;">
                <strong>¿Confirmas?</strong> Se pagarán <strong>${formatearMontoToken(entrega.hito.monto)}</strong>
                al ejecutor <span class="hf-mono">${escapeHtml(entrega.proyecto.ejecutor)}</span>.
                El pago no se puede deshacer.
                ${entrega.criterio ? "" : "<div>Apruebas sin criterios verificados.</div>"}
                <div class="hf-inline-actions" style="margin-top: 0.6rem;">
                    <button type="button" class="hf-btn hf-btn-primary" data-confirmar>Sí, aprobar y pagar</button>
                    <button type="button" class="hf-btn hf-btn-secondary" data-volver>Volver</button>
                </div>
            </div>`
        : `
            <div class="hf-inline-actions" style="margin-top: 0.75rem;">
                <button type="button" class="hf-btn hf-btn-primary" data-aprobar ${falta || pendiente ? "disabled" : ""}>Aprobar hito</button>
            </div>
            ${falta ? `<p class="hf-help" style="margin-bottom: 0;">${escapeHtml(falta.mensaje)}</p>` : ""}`;

    return `
        ${casillas}
        ${aprobar}
        <div style="border-top: 1px solid var(--border); margin-top: 1rem; padding-top: 1rem;">
            <label class="hf-label" for="revision-motivo">Motivo del rechazo</label>
            <textarea id="revision-motivo" class="hf-textarea ${formulario.errorMotivo ? "hf-input-error" : ""}" rows="3"
                placeholder="Explica qué falta o qué debe corregir el ejecutor." ${bloqueado}>${escapeHtml(formulario.motivo)}</textarea>
            <div class="hf-field-error" id="revision-error-motivo">${escapeHtml(formulario.errorMotivo)}</div>
            <p class="hf-help">Puedes rechazar aunque el archivo no coincida o no se pueda descargar.</p>
            <button type="button" class="hf-btn hf-btn-danger" data-rechazar ${bloqueado}>Rechazar hito</button>
        </div>
        ${textoTransaccion()}`;
}

function pintarDecision() {
    const caja = document.getElementById("revision-decision");
    if (!caja || !entrega) return;
    caja.innerHTML = cuerpoDecision();
    pintarCancelacion();

    caja.querySelectorAll("[data-casilla]").forEach((casilla) => {
        casilla.addEventListener("change", () => {
            formulario[casilla.dataset.casilla] = casilla.checked;
            formulario.confirmando = false;
            pintarDecision();
        });
    });
    caja.querySelector("textarea")?.addEventListener("input", (evento) => {
        // Sin redibujar, para no perder el cursor.
        formulario.motivo = evento.target.value;
        if (formulario.errorMotivo && motivoValido(formulario.motivo)) {
            formulario.errorMotivo = "";
            evento.target.classList.remove("hf-input-error");
            caja.querySelector("#revision-error-motivo").textContent = "";
        }
    });
    caja.querySelector("[data-aprobar]")?.addEventListener("click", () => {
        formulario.confirmando = true;
        resultado = null;
        pintarResultado(entrega.cuenta);
        pintarDecision();
    });
    caja.querySelector("[data-volver]")?.addEventListener("click", () => {
        formulario.confirmando = false;
        pintarDecision();
    });
    caja.querySelector("[data-confirmar]")?.addEventListener("click", () => enviar("aprobar"));
    caja.querySelector("[data-rechazar]")?.addEventListener("click", () => {
        if (!motivoValido(formulario.motivo)) {
            formulario.errorMotivo = "Escribe el motivo del rechazo.";
            pintarDecision();
            caja.querySelector("textarea").focus();
            return;
        }
        enviar("rechazar");
    });
}

async function seleccionarArchivo(archivo) {
    const turno = ++seleccion;
    const revisado = formulario;
    const hashRegistrado = entrega.hito.evidenciaHash;
    const hashAnterior = revisado.archivo?.hash;
    revisado.confirmando = false;
    revisado.archivo = archivo ? { nombre: archivo.name, calculando: true } : null;
    refrescarIntegridad();
    if (!archivo) return;

    let comprobado;
    try {
        comprobado = { nombre: archivo.name, ...await comprobarIntegridad(archivo, hashRegistrado) };
    } catch (error) {
        comprobado = { nombre: archivo.name, error: error.message };
    }
    // Se descarta si mientras tanto se eligió otro archivo o cambió la entrega.
    if (turno !== seleccion || revisado !== formulario) return;
    // Lo marcado se refería al archivo anterior.
    if (hashAnterior && comprobado.hash !== hashAnterior) {
        revisado.revisoCriterio = false;
        revisado.aceptaSinCriterio = false;
    }
    revisado.archivo = comprobado;
    refrescarIntegridad();
}

function refrescarIntegridad() {
    const caja = document.getElementById("revision-integridad");
    if (caja) caja.innerHTML = textoIntegridad();
    pintarDecision();
}

async function dibujar() {
    const turno = ++lectura;
    if (!Number.isInteger(idProyecto) || idProyecto <= 0) {
        elTitulo.textContent = "Proyecto no encontrado";
        elContenido.innerHTML = `<div class="hf-alert hf-alert-danger">El número del proyecto falta o no es válido.</div>`;
        return;
    }
    elVolver.innerHTML = ` · <a href="./assigned-project.html?id=${idProyecto}">Detalle del encargo</a>`;

    const acceso = await revisarAcceso();
    if (turno !== lectura) return;
    if (acceso.problema) {
        elSubtitulo.textContent = "";
        pintarResultado(acceso.cuenta);
        pintarEstado(elContenido, acceso.problema, { error: acceso.error, reintentar: dibujar });
        return;
    }

    let p, ahora, metadatos, puedeCancelar;
    try {
        p = await obtenerProyectoConHitos(idProyecto);
        [ahora, metadatos, puedeCancelar] = await Promise.all([
            api.obtenerTiempo(),
            cargarMetadatos(p),
            puedeCancelarPorVencimiento(api, p, acceso.cuenta)
        ]);
    } catch (error) {
        if (turno !== lectura) return;
        if (comoHitoFundError(error).codigo === "PROYECTO_INEXISTENTE") {
            elTitulo.textContent = "Proyecto no encontrado";
            pintarAviso("Proyecto no encontrado", `No existe el proyecto #${idProyecto}.`);
            return;
        }
        pintarEstado(elContenido, "error", { error, reintentar: dibujar });
        return;
    }
    if (turno !== lectura) return;

    const revision = estadoRevision({ proyecto: p, hitos: p.hitos, cuenta: acceso.cuenta, ahora });
    document.title = `Revisar hito · ${p.titulo} · HitoFund`;
    elTitulo.textContent = p.titulo;
    elSubtitulo.textContent = `Revisión de evidencias · ID #${p.id}`;
    cancelable = puedeCancelar ? { cuenta: acceso.cuenta, proyecto: p } : null;
    if (!puedeCancelar) confirmaCancelar = null;

    if (revision.caso === "no-designado" || revision.caso === "sin-revision") {
        entrega = null;
        pintarResultado(acceso.cuenta);
        if (revision.caso === "no-designado") {
            pintarAviso("No puedes revisar este proyecto", "Solo el verificador designado puede revisar sus evidencias. Cambia a su cuenta.");
            return;
        }
        const rechazado = p.estado === "EnEjecucion" && revision.hito?.estado === "Rechazado";
        const observacion = rechazado
            ? `<p class="hf-small" style="word-break: break-word;"><strong>Observación registrada:</strong> ${escapeHtml(revision.hito.motivoRechazo)}</p>`
            : "";
        if (cancelable) {
            pintarAviso(
                `Venció el plazo del hito ${revision.indice + 1}`,
                `El ejecutor no tiene una entrega presentada y la fecha límite (${formatearFecha(revision.hito.fechaLimite)}) ya pasó. Puedes cancelar el proyecto para que se reembolse el saldo no pagado.`,
                `${observacion}<div id="revision-cancelacion"></div>`
            );
            pintarCancelacion();
            return;
        }
        pintarAviso(
            "No hay un hito en revisión",
            rechazado
                ? `El hito ${revision.indice + 1} fue rechazado y espera que el ejecutor presente una nueva evidencia.`
                : "No hay ninguna entrega esperando tu decisión en este proyecto.",
            observacion
        );
        return;
    }

    const vista = instantanea(p, p.hitos);
    const firma = `${acceso.cuenta}|${JSON.stringify(vista)}`;
    if (entrega?.firma !== firma) {
        formulario = formularioVacio();
        // Una entrega nueva deja sin sentido el comprobante anterior.
        if (resultado?.tipo === "success") resultado = null;
    }
    entrega = {
        firma,
        vista,
        cuenta: acceso.cuenta,
        proyecto: p,
        hito: revision.hito,
        indice: revision.indice,
        limite: revision.limite,
        caso: revision.caso,
        criterio: criterioVerificado(metadatos, revision.indice),
        ahora
    };

    pintarResultado(acceso.cuenta);
    elContenido.innerHTML = `
        <div class="hf-detail-grid">
            <div class="hf-stack" style="min-width: 0;">
                ${bloqueHito()}
                ${bloqueIntegridad()}
            </div>
            <div class="hf-stack" style="min-width: 0;">
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Tu decisión</h2>
                    <div id="revision-decision"></div>
                </section>
            </div>
        </div>`;
    elContenido.querySelector("#revision-archivo").addEventListener("change", (evento) => {
        seleccionarArchivo(evento.target.files[0]);
    });
    pintarDecision();
}

function resultadoExito(accion, tx, decidida) {
    const numero = decidida.indice + 1;
    if (accion === "aprobar") {
        return {
            texto: `Aprobaste el hito ${numero}.`,
            detalle: `Se pagaron ${formatearMontoToken(decidida.hito.monto)} al ejecutor ${decidida.proyecto.ejecutor}.`,
            tx
        };
    }
    return {
        texto: `Rechazaste el hito ${numero}. El ejecutor puede presentar una nueva evidencia antes de la fecha límite del hito.`,
        detalle: `Observación registrada: ${formulario.motivo.trim()}`,
        tx
    };
}

function resultadoError(cuenta, error) {
    const codigo = comoHitoFundError(error).codigo;
    const aviso = codigo === "FIRMA_RECHAZADA" || codigo === "DATOS_CAMBIARON";
    return {
        cuenta,
        tipo: aviso ? "warning" : "danger",
        texto: codigo === "FIRMA_RECHAZADA" ? `${mensajeError(error)} No se envió nada.` : mensajeError(error)
    };
}

async function enviar(accion) {
    if (pendiente || !entrega) return;
    const decidida = entrega;
    const { cuenta, vista, criterio } = decidida;
    const { archivo, revisoCriterio, aceptaSinCriterio, motivo } = formulario;
    pendiente = { hash: null };
    formulario.confirmando = false;
    resultado = null;
    pintarResultado(cuenta);
    pintarDecision();

    const opciones = {
        alEnviar: (hash) => {
            pendiente = { hash };
            pintarDecision();
        }
    };
    try {
        const tx = accion === "aprobar"
            ? await aprobarRevision(api, {
                id: idProyecto, vista, criterio, revisoCriterio, aceptaSinCriterio,
                hashArchivo: archivo?.hash ?? null
            }, opciones)
            : await rechazarRevision(api, { id: idProyecto, vista, motivo }, opciones);
        resultado = { cuenta, tipo: "success", ...resultadoExito(accion, tx, decidida) };
    } catch (error) {
        resultado = resultadoError(cuenta, error);
    } finally {
        pendiente = null;
    }
    await dibujar();
    elResultado.scrollIntoView({ block: "nearest" });
}

async function cancelar() {
    if (pendiente || !cancelable) return;
    const { cuenta, proyecto: p } = cancelable;
    pendiente = { hash: null };
    confirmaCancelar = null;
    resultado = null;
    pintarResultado(cuenta);
    pintarCancelacion();

    try {
        const tx = await cancelarPorVencimiento(api, idProyecto, {
            alEnviar: (hash) => {
                pendiente = { hash };
                pintarCancelacion();
            }
        });
        resultado = {
            cuenta,
            tipo: "success",
            texto: "Cancelaste el proyecto.",
            detalle: `Los aportantes ya pueden retirar el saldo no pagado (${formatearMontoToken(p.recaudado - p.pagado)}).`,
            tx
        };
    } catch (error) {
        resultado = resultadoError(cuenta, error);
    } finally {
        pendiente = null;
    }
    await dibujar();
    elResultado.scrollIntoView({ block: "nearest" });
}

await montarCabeceraVerificador({ onCambioCuenta: dibujar });
await dibujar();

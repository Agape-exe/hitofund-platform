/**
 * Formulario para aportar a un proyecto (frontend/funder/contribute.html?id=N).
 *
 * Aportar son DOS transacciones distintas, porque el token ERC-20 así lo exige:
 *   1) approve  → autorizar al contrato HitoFund a mover `monto` del token del financiador.
 *   2) depositar → el contrato toma ese monto y lo deja en custodia.
 * Si el financiador rechaza la firma del paso 1, NO se intenta el paso 2.
 *
 * Las validaciones (validacion-aporte.js) solo evitan firmar algo que el contrato rechazaría;
 * la regla definitiva siempre la aplica el contrato.
 */

import { api, mismaDireccion } from "../../shared/api/index.js";
import { intentarParsearMontoToken, TOKEN_SIMBOLO } from "../../shared/evidence/money.js";
import { montarCabecera } from "../../shared/navigation/nav-financiador.js";
import { validarAporte } from "./validacion-aporte.js";
import { ahoraCadena, enlaceTransaccion, obtenerProyectoConHitos } from "../../executor/js/interfaz-ejecutor.js";
import {
    escapeHtml,
    formatearFecha,
    formatearMontoToken,
    mensajeError,
    porcentaje,
    restanteParaMeta,
    textoPlazo
} from "../../catalog/js/comun.js";

const idProyecto = Number(new URLSearchParams(location.search).get("id"));
const elTitulo = document.getElementById("aportar-titulo");
const elSubtitulo = document.getElementById("aportar-subtitulo");
const elAlerta = document.getElementById("aportar-alerta");
const elContenido = document.getElementById("aportar-contenido");
document.getElementById("aportar-volver").href = Number.isInteger(idProyecto) && idProyecto > 0
    ? `../catalog/project-detail.html?id=${idProyecto}`
    : "../catalog/index.html";

/** Contexto leído de la cadena al dibujar la página; lo usa la validación en vivo. */
let ctx = null;
/** true mientras hay transacciones en curso (evita doble envío). */
let enviando = false;

function avisar(tipo, texto) {
    elAlerta.className = `hf-alert hf-alert-${tipo}`;
    elAlerta.textContent = texto;
    elAlerta.hidden = !texto;
}

async function leerContexto() {
    const proyecto = await obtenerProyectoConHitos(idProyecto);
    const cuenta = await api.obtenerCuenta().catch(() => null);
    const ahora = await ahoraCadena();
    const red = await api.obtenerRed().catch(() => null);
    const redCorrecta = red ? red.esCorrecta : true;
    let rol = "visitante";
    let saldo = 0n;
    let allowance = 0n;
    let faucet = null;
    let errorLectura = null;
    if (cuenta) {
        try {
            [rol, saldo, allowance, faucet] = await Promise.all([
                api.obtenerRol(idProyecto),
                api.obtenerSaldoToken(),
                api.obtenerAllowance(),
                api.estadoFaucet()
            ]);
        } catch (error) {
            errorLectura = mensajeError(error);
        }
    }
    return { proyecto, cuenta, ahora, rol, saldo, allowance, faucet, errorLectura, redCorrecta, red };
}

function pasosHtml() {
    return `
        <div class="hf-stepper" aria-label="Pasos del aporte">
            <div class="hf-step" id="paso-1"><strong>Paso 1 · Autorizar</strong><span id="paso-1-texto">Permite que HitoFund use tu monto.</span></div>
            <div class="hf-step" id="paso-2"><strong>Paso 2 · Depositar</strong><span id="paso-2-texto">El contrato custodia tu aporte.</span></div>
        </div>`;
}

function marcarPaso(n, estado, texto) {
    const el = document.getElementById(`paso-${n}`);
    if (!el) return;
    el.className = `hf-step ${estado}`;
    if (texto) document.getElementById(`paso-${n}-texto`).textContent = texto;
}

function bloqueFaucet({ faucet, cuenta }) {
    if (!cuenta || !faucet) return "";
    const cuando = faucet.puedeUsar
        ? `Puedes pedir ${formatearMontoToken(faucet.cantidad)} gratis (token de prueba, sin valor real).`
        : `Ya usaste el faucet. Podrás pedir de nuevo el ${escapeHtml(formatearFecha(faucet.proximo))}.`;
    return `
        <section class="hf-card">
            <h2 class="hf-section-title" style="margin-top: 0;">¿Sin tokens de prueba?</h2>
            <p class="hf-small hf-muted">${cuando}</p>
            <button type="button" id="btn-faucet" class="hf-btn hf-btn-secondary hf-btn-sm" ${faucet.puedeUsar ? "" : "disabled"}>Pedir ${escapeHtml(TOKEN_SIMBOLO)} de prueba</button>
        </section>`;
}

async function dibujar() {
    if (enviando) return; // no redibujar a mitad de una operación
    if (!Number.isInteger(idProyecto) || idProyecto <= 0) {
        elTitulo.textContent = "Proyecto no indicado";
        avisar("danger", "El número del proyecto falta o no es válido. Elige uno desde el catálogo.");
        return;
    }

    // Si la pantalla se redibuja (cambió la red o los datos) no hay que borrar lo que el usuario escribía.
    const montoEscrito = document.getElementById("aporte-monto")?.value ?? "";
    try {
        ctx = await leerContexto();
    } catch (error) {
        elTitulo.textContent = "Proyecto no encontrado";
        avisar("danger", mensajeError(error));
        elContenido.innerHTML = "";
        return;
    }
    const { proyecto: p, cuenta, ahora, saldo, allowance, faucet, errorLectura } = ctx;

    document.title = `Aportar a ${p.titulo} · HitoFund`;
    elTitulo.textContent = `Aportar a «${p.titulo}»`;
    elSubtitulo.textContent = cuenta
        ? `Cuenta conectada: ${cuenta}`
        : "Conecta tu billetera en la barra superior para aportar.";
    avisar(errorLectura ? "warning" : "info", errorLectura ? `No se pudo leer tu billetera: ${errorLectura}` : "");

    const pct = porcentaje(p.recaudado, p.meta);
    elContenido.innerHTML = `
        <div class="hf-detail-grid">
            <div class="hf-stack">
                <section class="hf-form-section">
                    <h2 class="hf-section-title" style="margin-top: 0;">Tu aporte</h2>
                    ${pasosHtml()}
                    <div class="hf-field">
                        <label class="hf-label" for="aporte-monto">Monto a aportar (${escapeHtml(TOKEN_SIMBOLO)})</label>
                        <div class="hf-amount-row">
                            <input id="aporte-monto" class="hf-input" type="text" inputmode="decimal" autocomplete="off" placeholder="Ej. 150">
                            <button type="button" id="btn-max" class="hf-btn hf-btn-secondary" title="Lo máximo que puedes aportar ahora">Máximo</button>
                        </div>
                        <div class="hf-help">
                            Faltan <strong>${formatearMontoToken(restanteParaMeta(p))}</strong> para la meta ·
                            Tu saldo: <strong>${cuenta ? formatearMontoToken(saldo) : "—"}</strong>
                        </div>
                        <div class="hf-field-error" id="aporte-error" role="alert"></div>
                    </div>
                    <div class="hf-inline-actions">
                        <button type="button" id="btn-aportar" class="hf-btn hf-btn-primary" disabled>Aportar</button>
                    </div>
                    <p class="hf-small hf-muted" style="margin-bottom: 0;">
                        Verás <strong>dos</strong> confirmaciones en tu billetera: primero autorizar y luego depositar.
                        ${allowance > 0n ? `Ya tienes autorizados ${formatearMontoToken(allowance)}; si alcanza, se salta el paso 1.` : ""}
                    </p>
                </section>
                <div id="aporte-recibo"></div>
            </div>

            <div class="hf-stack">
                <section class="hf-card">
                    <h2 class="hf-section-title" style="margin-top: 0;">Estado del proyecto</h2>
                    <div class="hf-progress-wrap">
                        <div class="hf-progress-labels">
                            <span><strong>${formatearMontoToken(p.recaudado)}</strong> de ${formatearMontoToken(p.meta)}</span>
                            <span>${pct}%</span>
                        </div>
                        <div class="hf-progress-track"><div class="hf-progress-fill" style="width: ${pct}%"></div></div>
                    </div>
                    <dl class="hf-dl" style="margin-top: 0.9rem;">
                        <dt>Financiación hasta</dt>
                        <dd>${escapeHtml(formatearFecha(p.fechaLimiteFinanciacion))}
                            <div class="hf-small hf-muted">${escapeHtml(textoPlazo(p.fechaLimiteFinanciacion, ahora))}</div></dd>
                        <dt>Hitos</dt><dd>${p.cantidadHitos}</dd>
                    </dl>
                </section>
                ${bloqueFaucet({ faucet, cuenta })}
            </div>
        </div>`;

    conectarFormulario();
    document.getElementById("aporte-monto").value = montoEscrito;
    validarEnVivo();
}

function montoActual() {
    const texto = document.getElementById("aporte-monto").value;
    return { texto, monto: texto.trim() ? intentarParsearMontoToken(texto) : null };
}

/** Texto del problema actual (o null). */
function problemaActual() {
    const { texto, monto } = montoActual();
    return validarAporte({
        monto, texto,
        proyecto: ctx.proyecto, cuenta: ctx.cuenta, rol: ctx.rol, saldo: ctx.saldo, ahora: ctx.ahora,
        redCorrecta: ctx.redCorrecta
    });
}

function validarEnVivo() {
    const problema = problemaActual();
    const { texto } = montoActual();
    // No gritar el error antes de que el usuario escriba nada (salvo problemas del proyecto/cuenta).
    const mostrar = texto.trim() !== "" || (problema && !problema.startsWith("Escribe"));
    document.getElementById("aporte-error").textContent = mostrar && problema ? problema : "";
    document.getElementById("aporte-monto").classList.toggle("hf-input-error", Boolean(mostrar && problema && texto.trim()));
    document.getElementById("btn-aportar").disabled = Boolean(problema) || enviando;
}

function conectarFormulario() {
    const inp = document.getElementById("aporte-monto");
    inp.addEventListener("input", validarEnVivo);
    document.getElementById("btn-max").addEventListener("click", () => {
        const tope = ctx.saldo < restanteParaMeta(ctx.proyecto) ? ctx.saldo : restanteParaMeta(ctx.proyecto);
        inp.value = tope > 0n ? formatearMontoToken(tope, { incluirSimbolo: false }).replace(/,/g, "") : "";
        validarEnVivo();
    });
    document.getElementById("btn-aportar").addEventListener("click", aportar);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !problemaActual()) aportar(); });

    const btnFaucet = document.getElementById("btn-faucet");
    if (btnFaucet) {
        btnFaucet.addEventListener("click", async () => {
            btnFaucet.disabled = true;
            avisar("info", "Confirma en tu billetera para recibir los tokens de prueba...");
            try {
                await api.solicitarFaucet({ alEnviar: () => avisar("info", "Transacción enviada. Esperando confirmación...") });
                await dibujar();
                avisar("success", "Recibiste tus tokens de prueba.");
            } catch (error) {
                avisar("danger", mensajeError(error));
                btnFaucet.disabled = false;
            }
        });
    }
}

async function aportar() {
    const problema = problemaActual();
    if (problema || enviando) return;
    const { monto } = montoActual();
    const id = ctx.proyecto.id;

    enviando = true;
    document.getElementById("btn-aportar").disabled = true;
    document.getElementById("aporte-monto").disabled = true;
    document.getElementById("aporte-recibo").innerHTML = "";
    marcarPaso(1, "", "Permite que HitoFund use tu monto.");
    marcarPaso(2, "", "El contrato custodia tu aporte.");
    avisar("", "");

    try {
        // Paso 1: autorizar (solo si lo autorizado no alcanza). Fija el valor, no lo suma.
        const allowance = await api.obtenerAllowance();
        if (allowance < monto) {
            marcarPaso(1, "activo", "Confirma la autorización en tu billetera…");
            await api.autorizarTokens(monto, { alEnviar: () => marcarPaso(1, "activo", "Enviada. Esperando confirmación…") });
            marcarPaso(1, "hecho", `Autorizaste ${formatearMontoToken(monto)}.`);
        } else {
            marcarPaso(1, "hecho", "Ya tenías autorizado suficiente: se omite.");
        }

        // Paso 2: depositar.
        marcarPaso(2, "activo", "Confirma el depósito en tu billetera…");
        const r = await api.depositar(id, monto, { alEnviar: () => marcarPaso(2, "activo", "Enviado. Esperando confirmación…") });
        marcarPaso(2, "hecho", "Aporte confirmado.");

        enviando = false;
        await dibujar();
        mostrarRecibo(r, monto);
    } catch (error) {
        // Si falló el paso 1 no se intentó el 2; si falló el 2, el 1 queda hecho (la autorización sigue vigente).
        const falloPaso = document.getElementById("paso-2")?.classList.contains("activo") ? 2 : 1;
        marcarPaso(falloPaso, "error", falloPaso === 1 ? "No se completó la autorización." : "No se completó el depósito.");
        avisar("danger", mensajeError(error));
        enviando = false;
        document.getElementById("aporte-monto").disabled = false;
        validarEnVivo();
    }
}

function mostrarRecibo(r, monto) {
    const enlace = enlaceTransaccion(r.hash);
    const comprobante = enlace
        ? `<a href="${escapeHtml(enlace)}" target="_blank" rel="noopener noreferrer">Ver transacción en Etherscan</a>`
        : `<span class="hf-muted">Transacción simulada (modo simulación): <span class="hf-mono">${escapeHtml(r.hash)}</span></span>`;
    document.getElementById("aporte-recibo").innerHTML = `
        <section class="hf-card" style="border-color: var(--success); background: var(--success-soft);">
            <h2 class="hf-section-title" style="margin-top: 0;">¡Aporte realizado!</h2>
            <dl class="hf-dl">
                <dt>Monto</dt><dd><strong>${formatearMontoToken(monto)}</strong></dd>
                <dt>Bloque</dt><dd>${r.bloque}</dd>
                <dt>Comprobante</dt><dd>${comprobante}</dd>
            </dl>
            <div class="hf-inline-actions" style="margin-top: 0.8rem;">
                <a class="hf-btn hf-btn-primary hf-btn-sm" href="./index.html">Ver mis aportes</a>
                <a class="hf-btn hf-btn-secondary hf-btn-sm" href="../catalog/project-detail.html?id=${ctx.proyecto.id}">Ver el proyecto</a>
            </div>
        </section>`;
}

// La cabecera avisa (onCambioCuenta) cuando cambia la cuenta, la red o los datos.
await montarCabecera({ activa: "catalogo", onCambioCuenta: dibujar });
await dibujar();

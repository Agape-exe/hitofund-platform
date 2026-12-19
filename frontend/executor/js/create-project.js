import { api, comoHitoFundError, CATEGORIAS, ETIQUETAS_CATEGORIA } from "../../shared/api/index.js";
import {
    construirMetadatosProyecto,
    generarMetadatosYHash
} from "../../shared/evidence/hash.js";
import {
    parsearMontoToken,
    intentarParsearMontoToken,
    formatearMontoToken
} from "../../shared/evidence/money.js";
import {
    MAX_HITOS,
    MIN_HITOS,
    aTimestampSegundos,
    validarEnlaceMetadatos,
    validarProyectoYHitos,
    debeInvalidarMetadatosPorCuenta,
    construirConfirmacionProyecto
} from "../../shared/evidence/validation.js";
import { escapeHtml } from "../../shared/evidence/html.js";
import { renderizarHeader } from "../../shared/navigation/header.js";
import { ahoraCadena, guardarCopiaMetadatos, enlaceTransaccion } from "./interfaz-ejecutor.js";
import { crearControladorPublicacion, ejecutarFlujoPublicacion } from "./estado-publicacion.js";

function toLocalDatetimeInput(unixSeconds) {
    const d = new Date(unixSeconds * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let hitosState = [];
let metadataCongelada = null; // { jsonExacto, hash, tamanoBytes, ejecutorDireccion }
const controladorPublicacion = crearControladorPublicacion();

function invalidarMetadatos() {
    if (!metadataCongelada) return;
    metadataCongelada = null;
    document.getElementById("metadata-preview-box").hidden = true;
    document.getElementById("btn-download-metadata").disabled = true;
}

function leerDatosFormulario() {
    return {
        titulo: document.getElementById("titulo").value,
        categoria: document.getElementById("categoria").value,
        descripcion: document.getElementById("descripcion").value,
        meta: document.getElementById("meta").value,
        verificadorDireccion: document.getElementById("verificadorDireccion").value,
        fechaLimiteAceptacion: document.getElementById("fechaLimiteAceptacion").value,
        fechaLimiteFinanciacion: document.getElementById("fechaLimiteFinanciacion").value,
        plazoRevisionSegundos: Number(document.getElementById("plazoRevisionDias").value || 0) * 86400,
        ejecutorNombre: document.getElementById("ejecutorNombre").value,
        ejecutorOrganizacion: document.getElementById("ejecutorOrganizacion").value,
        ejecutorDireccion: document.getElementById("ejecutorDireccion").value
    };
}

function actualizarResumenHitos() {
    const summaryEl = document.getElementById("milestones-summary");
    const metaUnidades = intentarParsearMontoToken(document.getElementById("meta").value);

    let suma = 0n;
    let todosPositivos = true;
    for (const h of hitosState) {
        const m = intentarParsearMontoToken(h.monto);
        if (m === null || m <= 0n) {
            todosPositivos = false;
        } else {
            suma += m;
        }
    }

    if (metaUnidades === null || metaUnidades <= 0n) {
        summaryEl.className = "hf-alert hf-alert-info";
        summaryEl.innerHTML = `Suma actual de hitos: <strong>${formatearMontoToken(suma)}</strong>. Ingresa una meta total positiva para verificar la distribución.`;
        return;
    }

    const diferencia = metaUnidades - suma;
    if (diferencia === 0n && todosPositivos && hitosState.length >= MIN_HITOS) {
        summaryEl.className = "hf-alert hf-alert-success";
        summaryEl.innerHTML = `Distribución exacta: <strong>${formatearMontoToken(suma)}</strong> de ${formatearMontoToken(metaUnidades)} (${hitosState.length} ${hitosState.length === 1 ? "hito" : "hitos"}).`;
    } else if (diferencia > 0n) {
        summaryEl.className = "hf-alert hf-alert-warning";
        summaryEl.innerHTML = `Suma actual: <strong>${formatearMontoToken(suma)}</strong> / Meta: <strong>${formatearMontoToken(metaUnidades)}</strong> — Falta asignar <strong>${formatearMontoToken(diferencia)}</strong>.`;
    } else if (diferencia < 0n) {
        summaryEl.className = "hf-alert hf-alert-danger";
        summaryEl.innerHTML = `Suma actual: <strong>${formatearMontoToken(suma)}</strong> / Meta: <strong>${formatearMontoToken(metaUnidades)}</strong> — Excede la meta por <strong>${formatearMontoToken(-diferencia)}</strong>.`;
    } else {
        summaryEl.className = "hf-alert hf-alert-warning";
        summaryEl.innerHTML = `Verifica que todos los hitos tengan montos positivos válidos.`;
    }
}

function renderizarHitos() {
    const container = document.getElementById("milestones-container");
    const btnAdd = document.getElementById("btn-add-milestone");
    btnAdd.disabled = hitosState.length >= MAX_HITOS;

    container.innerHTML = hitosState.map((h, idx) => `
        <div class="hf-milestone-item" data-index="${idx}">
            <div class="hf-milestone-header">
                <strong>Hito #${idx + 1}</strong>
                <button type="button" class="hf-btn hf-btn-secondary hf-btn-sm btn-remove-milestone" data-index="${idx}" ${hitosState.length <= MIN_HITOS ? "disabled" : ""}>
                    Eliminar
                </button>
            </div>
            <div class="hf-form-grid">
                <div class="hf-field">
                    <label class="hf-label" for="hito-entregable-${idx}">Nombre o entregable *</label>
                    <input id="hito-entregable-${idx}" class="hf-input milestone-input" data-field="entregable" data-index="${idx}" type="text" value="${escapeHtml(h.entregable)}" placeholder="Ej. Planos y diseño CAD">
                    <span class="hf-field-error" data-error-for="hito_${idx}_entregable"></span>
                </div>
                <div class="hf-field">
                    <label class="hf-label" for="hito-monto-${idx}">Monto asignado (htPEN) *</label>
                    <input id="hito-monto-${idx}" class="hf-input milestone-input" data-field="monto" data-index="${idx}" type="text" inputmode="decimal" value="${escapeHtml(h.monto)}" placeholder="Ej. 800">
                    <span class="hf-field-error" data-error-for="hito_${idx}_monto"></span>
                </div>
                <div class="hf-field">
                    <label class="hf-label" for="hito-fecha-${idx}">Fecha límite *</label>
                    <input id="hito-fecha-${idx}" class="hf-input milestone-input" data-field="fechaLimite" data-index="${idx}" type="datetime-local" value="${escapeHtml(h.fechaLimite)}">
                    <span class="hf-field-error" data-error-for="hito_${idx}_fecha"></span>
                </div>
                <div class="hf-field hf-field-full">
                    <label class="hf-label" for="hito-criterio-${idx}">Criterio de aceptación *</label>
                    <textarea id="hito-criterio-${idx}" class="hf-textarea milestone-input" data-field="criterioAceptacion" data-index="${idx}" rows="2" placeholder="Condiciones objetivas que el verificador evaluará...">${escapeHtml(h.criterioAceptacion)}</textarea>
                    <span class="hf-field-error" data-error-for="hito_${idx}_criterio"></span>
                </div>
            </div>
        </div>
    `).join("");

    container.querySelectorAll(".milestone-input").forEach((el) => {
        el.addEventListener("input", (e) => {
            const i = Number(e.target.dataset.index);
            const field = e.target.dataset.field;
            hitosState[i][field] = e.target.value;
            invalidarMetadatos();
            if (field === "monto") {
                actualizarResumenHitos();
            }
        });
    });

    container.querySelectorAll(".btn-remove-milestone").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            if (hitosState.length <= MIN_HITOS) return;
            const i = Number(e.currentTarget.dataset.index);
            hitosState.splice(i, 1);
            invalidarMetadatos();
            renderizarHitos();
            actualizarResumenHitos();
        });
    });

    actualizarResumenHitos();
}

function limpiarErroresUI() {
    document.getElementById("form-global-errors").hidden = true;
    document.getElementById("form-global-errors").innerHTML = "";
    document.querySelectorAll("[data-error-for]").forEach((el) => {
        el.textContent = "";
    });
}

function mostrarErroresUI(errores, erroresPorCampo) {
    const globalEl = document.getElementById("form-global-errors");
    globalEl.hidden = false;
    globalEl.innerHTML = `
        <strong>No se puede continuar. Corrige los siguientes puntos:</strong>
        <ul style="margin: 0.4rem 0 0 1.2rem;">
            ${errores.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
        </ul>
    `;
    for (const [campo, msg] of Object.entries(erroresPorCampo)) {
        const span = document.querySelector(`[data-error-for="${campo}"]`);
        if (span) span.textContent = msg;
    }
    globalEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/** Dirección de "Verificador 1" en el modo simulación; vacía en modo blockchain. */
async function verificadorDeEjemplo() {
    if (!api.simulacion) return "";
    const cuentas = await api.simulacion.listarCuentas();
    return cuentas.find((c) => c.nombre === "Verificador 1")?.direccion || "";
}

async function cargarEjemploRobotVelocista() {
    const ahora = await ahoraCadena();
    const dia = 86400;

    document.getElementById("titulo").value = "Robot velocista";
    document.getElementById("categoria").value = "1";
    document.getElementById("descripcion").value = "Desarrollo, construcción y pruebas de pista de un robot velocista universitario de competición.";
    document.getElementById("meta").value = "2400";
    document.getElementById("verificadorDireccion").value = await verificadorDeEjemplo();
    document.getElementById("fechaLimiteAceptacion").value = toLocalDatetimeInput(ahora + 3 * dia);
    document.getElementById("fechaLimiteFinanciacion").value = toLocalDatetimeInput(ahora + 10 * dia);
    document.getElementById("plazoRevisionDias").value = "5";
    document.getElementById("ejecutorNombre").value = "Equipo Robótica Ejemplo";
    document.getElementById("ejecutorOrganizacion").value = "Universidad Ejemplo";

    hitosState = [
        {
            entregable: "Planos y diseño CAD",
            monto: "800",
            fechaLimite: toLocalDatetimeInput(ahora + 20 * dia),
            criterioAceptacion: "Planos CAD 3D, lista de componentes y diagrama de circuito completos."
        },
        {
            entregable: "Construcción del prototipo",
            monto: "1000",
            fechaLimite: toLocalDatetimeInput(ahora + 35 * dia),
            criterioAceptacion: "Prototipo ensamblado con prueba de sensores y movimiento en pista."
        },
        {
            entregable: "Pruebas y entrega final",
            monto: "600",
            fechaLimite: toLocalDatetimeInput(ahora + 50 * dia),
            criterioAceptacion: "Cronometraje oficial en circuito cerrado e informe final."
        }
    ];
    invalidarMetadatos();
    limpiarErroresUI();
    renderizarHitos();
}

async function manejarGenerarMetadatos() {
    limpiarErroresUI();
    const cuenta = await api.obtenerCuenta();
    const datos = leerDatosFormulario();
    const validacion = validarProyectoYHitos(datos, hitosState, cuenta, await ahoraCadena());
    if (!validacion.valido) {
        mostrarErroresUI(validacion.errores, validacion.erroresPorCampo);
        return;
    }

    const metaUnidades = parsearMontoToken(datos.meta);
    const metaObj = construirMetadatosProyecto({
        titulo: datos.titulo,
        descripcion: datos.descripcion,
        categoria: Number(datos.categoria),
        categoriaLabel: ETIQUETAS_CATEGORIA[CATEGORIAS[Number(datos.categoria)]],
        ejecutorNombre: datos.ejecutorNombre,
        ejecutorOrganizacion: datos.ejecutorOrganizacion,
        ejecutorDireccion: cuenta,
        verificadorDireccion: datos.verificadorDireccion,
        metaTokens: datos.meta,
        metaUnidadesMinimas: metaUnidades.toString(),
        fechaLimiteAceptacion: aTimestampSegundos(datos.fechaLimiteAceptacion),
        fechaLimiteFinanciacion: aTimestampSegundos(datos.fechaLimiteFinanciacion),
        plazoRevisionSegundos: datos.plazoRevisionSegundos,
        hitos: hitosState.map((h) => ({
            entregable: h.entregable,
            montoTokens: h.monto,
            montoUnidadesMinimas: parsearMontoToken(h.monto).toString(),
            fechaLimite: aTimestampSegundos(h.fechaLimite),
            criterioAceptacion: h.criterioAceptacion
        }))
    });

    const metaGen = await generarMetadatosYHash(metaObj);
    metadataCongelada = {
        ...metaGen,
        ejecutorDireccion: String(cuenta).trim().toLowerCase()
    };

    document.getElementById("metadata-hash-output").textContent = metadataCongelada.hash;
    document.getElementById("metadata-bytes-output").textContent = String(metadataCongelada.tamanoBytes);
    document.getElementById("metadata-json-preview").value = metadataCongelada.jsonExacto;
    document.getElementById("metadata-preview-box").hidden = false;
    document.getElementById("btn-download-metadata").disabled = false;
}

function manejarDescargarMetadatos() {
    if (!metadataCongelada) return;
    const blob = new Blob([metadataCongelada.jsonExacto], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hitofund-metadata.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

async function mostrarReciboConfirmado(id, hash, enlaceExplorador) {
    const receiptEl = document.getElementById("publish-receipt");
    const btnPublish = document.getElementById("btn-publish");
    if (metadataCongelada) {
        guardarCopiaMetadatos(metadataCongelada.hash, metadataCongelada.jsonExacto);
    }
    receiptEl.className = "hf-alert hf-alert-success";
    receiptEl.hidden = false;
    receiptEl.innerHTML = `
        <strong>¡Proyecto publicado exitosamente!</strong> (Estado inicial: <em>Esperando verificador</em>)<br>
        ID asignado: <strong>#${id}</strong><br>
        Hash de transacción: <span class="hf-mono">${escapeHtml(hash)}</span><br>
        <div class="hf-actions-row" style="margin-top: 0.75rem;">
            <a class="hf-btn hf-btn-primary hf-btn-sm" href="./project-detail.html?id=${id}">Ver detalle del proyecto</a>
            ${enlaceExplorador ? `<a class="hf-btn hf-btn-secondary hf-btn-sm" href="${escapeHtml(enlaceExplorador)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan</a>` : ""}
        </div>
    `;
    document.getElementById("create-project-form").reset();
    invalidarMetadatos();
    hitosState = [];
    renderizarHitos();
    await sincronizarCuentaUI();
    btnPublish.disabled = true;
    btnPublish.textContent = "Proyecto publicado";
    receiptEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function mostrarEstadoIncierto(txHash) {
    const receiptEl = document.getElementById("publish-receipt");
    const btnPublish = document.getElementById("btn-publish");
    const urlTx = enlaceTransaccion(txHash);

    btnPublish.disabled = true;
    btnPublish.textContent = "Confirmación pendiente";

    const renderPendiente = (notaExtra = "") => {
        receiptEl.className = "hf-alert hf-alert-warning";
        receiptEl.hidden = false;
        receiptEl.innerHTML = `
            <strong>La transacción fue enviada, pero no se pudo confirmar su estado.</strong>
            Verifica su estado en la blockchain antes de volver a intentarlo.<br>
            Hash de transacción: <span class="hf-mono">${escapeHtml(txHash)}</span>
            ${notaExtra ? `<div style="margin-top: 0.4rem; font-size: 0.88rem;">${escapeHtml(notaExtra)}</div>` : ""}
            <div class="hf-actions-row" style="margin-top: 0.75rem;">
                ${urlTx ? `<a class="hf-btn hf-btn-secondary hf-btn-sm" href="${escapeHtml(urlTx)}" target="_blank" rel="noopener noreferrer">Ver en Etherscan (Sepolia)</a>` : ""}
                <button type="button" id="btn-check-pending-tx" class="hf-btn hf-btn-primary hf-btn-sm">Consultar estado de la transacción</button>
            </div>
        `;
        const btnCheck = document.getElementById("btn-check-pending-tx");
        if (btnCheck) {
            btnCheck.addEventListener("click", async () => {
                btnCheck.disabled = true;
                btnCheck.textContent = "Consultando...";
                const check = await controladorPublicacion.consultarEstadoPendiente(
                    (hash) => api.obtenerEstadoTransaccion(hash)
                );
                if (check.estado === "confirmada" && check.proyectoId) {
                    await mostrarReciboConfirmado(check.proyectoId, check.txHash, enlaceTransaccion(check.txHash));
                } else if (check.estado === "confirmada_sin_evento") {
                    renderPendiente(
                        "La transacción fue confirmada en la blockchain (status 1), pero no se encontró un evento ProyectoCreado válido de HitoFund. " +
                        "Verifica el resultado en Etherscan; no se permite volver a publicar."
                    );
                } else if (check.estado === "revertida") {
                    receiptEl.hidden = true;
                    mostrarErroresUI(["La transacción anterior fue revertida en la blockchain. Puedes corregir e intentarlo nuevamente."], {});
                    btnPublish.disabled = false;
                    btnPublish.textContent = "Publicar proyecto";
                } else if (check.error) {
                    renderPendiente(comoHitoFundError(check.error).mensaje);
                } else {
                    const detalle = check.estadoTx === "pendiente"
                        ? "La transacción sigue pendiente de confirmación en la red."
                        : "La transacción aún no aparece confirmada en el nodo RPC. Verifica en Etherscan.";
                    renderPendiente(detalle);
                }
            });
        }
    };

    renderPendiente();
    receiptEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function manejarPublicacion(e) {
    e.preventDefault();
    const btnPublish = document.getElementById("btn-publish");
    const textoOriginal = btnPublish.innerHTML;
    const receiptEl = document.getElementById("publish-receipt");

    await ejecutarFlujoPublicacion({
        controlador: controladorPublicacion,
        obtenerCuenta: () => api.obtenerCuenta(),
        obtenerTiempo: () => ahoraCadena(),
        onBloqueoInicial: () => {
            limpiarErroresUI();
            btnPublish.disabled = true;
            btnPublish.innerHTML = `<span class="hf-spinner"></span> Validando...`;
        },
        validarYConfirmar: async (cuenta, ahora) => {
            const datos = leerDatosFormulario();
            const validacion = validarProyectoYHitos(datos, hitosState, cuenta, ahora);
            const errores = [...validacion.errores];
            const erroresPorCampo = { ...validacion.erroresPorCampo };

            if (debeInvalidarMetadatosPorCuenta(metadataCongelada, cuenta)) {
                invalidarMetadatos();
                errores.push("La cuenta conectada cambió. Regenera los metadatos JSON y su hash SHA-256 con la cuenta actual.");
            } else if (!metadataCongelada) {
                errores.push("Debes generar los metadatos JSON y su huella SHA-256 antes de publicar.");
            }

            const enlaceUri = document.getElementById("metadatosURI").value.trim();
            const resEnlace = validarEnlaceMetadatos(enlaceUri);
            if (!resEnlace.valido) {
                errores.push(resEnlace.motivo);
                erroresPorCampo.metadatosURI = resEnlace.motivo;
            }

            if (errores.length > 0) {
                return { ok: false, errores, erroresPorCampo };
            }

            const textoConfirmacion = construirConfirmacionProyecto(
                datos.titulo,
                datos.meta,
                hitosState,
                metadataCongelada.hash
            ) + (resEnlace.advertencia ? `\n\nAVISO: ${resEnlace.advertencia}` : "");

            if (!window.confirm(textoConfirmacion)) {
                return { ok: false, motivo: "cancelado" };
            }

            btnPublish.innerHTML = `<span class="hf-spinner"></span> Esperando confirmación...`;
            return {
                ok: true,
                datosProyecto: {
                    titulo: datos.titulo.trim(),
                    categoria: CATEGORIAS[Number(datos.categoria)],
                    verificador: datos.verificadorDireccion.trim(),
                    meta: parsearMontoToken(datos.meta),
                    fechaLimiteAceptacion: aTimestampSegundos(datos.fechaLimiteAceptacion),
                    fechaLimiteFinanciacion: aTimestampSegundos(datos.fechaLimiteFinanciacion),
                    plazoRevision: datos.plazoRevisionSegundos,
                    metadatosURI: enlaceUri,
                    metadatosHash: metadataCongelada.hash
                },
                hitos: hitosState.map((h) => ({
                    entregable: h.entregable.trim(),
                    monto: parsearMontoToken(h.monto),
                    fechaLimite: aTimestampSegundos(h.fechaLimite)
                }))
            };
        },
        enviarTransaccion: (datosProyecto, hitos, alEnviar) =>
            api.crearProyecto(datosProyecto, hitos, {
                alEnviar: (hash) => {
                    alEnviar(hash);
                    const urlTx = enlaceTransaccion(hash);
                    receiptEl.className = "hf-alert hf-alert-info";
                    receiptEl.hidden = false;
                    receiptEl.innerHTML = `
                        <strong>Transacción enviada — pendiente de confirmación en blockchain...</strong><br>
                        Hash de transacción: <span class="hf-mono">${escapeHtml(hash)}</span>
                        ${urlTx ? `<div class="hf-actions-row" style="margin-top: 0.5rem;"><a class="hf-btn hf-btn-secondary hf-btn-sm" href="${escapeHtml(urlTx)}" target="_blank" rel="noopener noreferrer">Ver transacción pendiente en Etherscan</a></div>` : ""}
                    `;
                }
            }),
        onValidacionFallida: (errores, erroresPorCampo) => {
            mostrarErroresUI(errores, erroresPorCampo);
            btnPublish.disabled = false;
            btnPublish.innerHTML = textoOriginal;
        },
        onCanceladoUsuario: () => {
            btnPublish.disabled = false;
            btnPublish.innerHTML = textoOriginal;
        },
        onConfirmada: async (resPub) => {
            await mostrarReciboConfirmado(
                resPub.proyectoId,
                resPub.txHash,
                resPub.resultado?.enlaceExplorador || enlaceTransaccion(resPub.txHash)
            );
        },
        onIncierta: (resPub) => {
            console.error("[HitoFund]", resPub.error);
            mostrarEstadoIncierto(resPub.txHash);
        },
        onErrorReintentable: (resPub) => {
            console.error("[HitoFund]", resPub.error);
            receiptEl.hidden = true;
            mostrarErroresUI([comoHitoFundError(resPub.error).mensaje], {});
            btnPublish.disabled = false;
            btnPublish.innerHTML = textoOriginal;
        }
    });
}

async function sincronizarCuentaUI() {
    const cuenta = await api.obtenerCuenta();
    document.getElementById("ejecutorDireccion").value = cuenta || "Sin conectar";
    if (debeInvalidarMetadatosPorCuenta(metadataCongelada, cuenta)) {
        invalidarMetadatos();
    }
}

async function init() {
    const headerRoot = document.getElementById("hf-header-root");
    await renderizarHeader(headerRoot, {
        paginaActiva: "create",
        onCambioCuenta: () => sincronizarCuentaUI()
    });
    await sincronizarCuentaUI();

    const ahora = await ahoraCadena();
    const dia = 86400;
    document.getElementById("fechaLimiteAceptacion").value = toLocalDatetimeInput(ahora + 3 * dia);
    document.getElementById("fechaLimiteFinanciacion").value = toLocalDatetimeInput(ahora + 10 * dia);

    hitosState = [
        {
            entregable: "",
            monto: "",
            fechaLimite: toLocalDatetimeInput(ahora + 20 * dia),
            criterioAceptacion: ""
        }
    ];
    renderizarHitos();

    // Invalidar hash si se modifica cualquier campo del proyecto
    document.getElementById("create-project-form").addEventListener("input", (e) => {
        if (e.target.id !== "metadatosURI" && !e.target.classList.contains("milestone-input")) {
            invalidarMetadatos();
        }
        if (e.target.id === "meta") {
            actualizarResumenHitos();
        }
    });

    document.getElementById("btn-add-milestone").addEventListener("click", () => {
        if (hitosState.length >= MAX_HITOS) return;
        hitosState.push({
            entregable: "",
            monto: "",
            fechaLimite: toLocalDatetimeInput(ahora + (20 + hitosState.length * 10) * dia),
            criterioAceptacion: ""
        });
        invalidarMetadatos();
        renderizarHitos();
    });

    document.getElementById("btn-load-example").addEventListener("click", cargarEjemploRobotVelocista);
    document.getElementById("btn-generate-metadata").addEventListener("click", manejarGenerarMetadatos);
    document.getElementById("btn-download-metadata").addEventListener("click", manejarDescargarMetadatos);
    document.getElementById("create-project-form").addEventListener("submit", manejarPublicacion);
}

init();

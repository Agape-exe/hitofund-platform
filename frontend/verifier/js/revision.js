/**
 * Reglas de la revisión de evidencias (Módulo 05, parte 2): qué se puede revisar, si el archivo
 * descargado es el registrado y aprobar o rechazar el hito actual. No toca el DOM y recibe la
 * `api` por parámetro, para probarse con el mock.
 *
 * El contrato es quien valida; aquí se replican sus condiciones solo para no pedir firmas que
 * fallarían, y se agregan las propias de la pantalla (integridad y criterio revisado).
 */

import { errorContrato, errorPropio, HitoFundError, mismaDireccion, mismoHash } from "../../shared/api/index.js";
import { calcularHash } from "../../shared/evidence/hash.js";

const AVISOS = Object.freeze({
    DATOS_CAMBIARON: "La entrega cambió desde que la abriste (estado, intento o hash). No se firmó nada: revisa los datos actuales.",
    HASH_NO_COINCIDE: "Selecciona el archivo descargado: solo se puede aprobar si su hash coincide con el registrado.",
    CRITERIO_SIN_REVISAR: "Marca que revisaste el criterio de aceptación.",
    CRITERIO_SIN_CONFIRMAR: "Confirma que apruebas aunque los criterios no se pudieron verificar."
});

function errorRevision(codigo) {
    return new HitoFundError({ codigo, mensaje: AVISOS[codigo], origen: "validacion" });
}

/** ¿El hito actual del proyecto espera la decisión del verificador (vigente o vencida)? */
export function hayHitoEnRevision(proyecto, hitos) {
    return proyecto.estado === "EnEjecucion" && hitos[proyecto.hitoActual]?.estado === "EnRevision";
}

/**
 * Qué puede hacer la cuenta con la revisión.
 * @param {{ proyecto: object, hitos: object[], cuenta: string|null, ahora: number }} p
 * @returns {{ caso: "no-designado"|"sin-revision"|"vencida"|"abierta", indice: number, hito: object|null, limite: number|null }}
 */
export function estadoRevision({ proyecto, hitos, cuenta, ahora }) {
    const indice = proyecto.hitoActual;
    const hito = hitos[indice] ?? null;
    const base = { indice, hito, limite: null };
    if (!mismaDireccion(cuenta, proyecto.verificador)) return { ...base, caso: "no-designado" };
    if (!hayHitoEnRevision(proyecto, hitos)) return { ...base, caso: "sin-revision" };
    const limite = hito.fechaEnvio + proyecto.plazoRevision;
    return { ...base, limite, caso: ahora <= limite ? "abierta" : "vencida" };
}

/** Lo que identifica la entrega que se está mostrando. */
export function instantanea(proyecto, hitos) {
    const indice = proyecto.hitoActual;
    const hito = hitos[indice];
    return {
        estado: proyecto.estado,
        indice,
        estadoHito: hito?.estado ?? null,
        intentos: hito?.intentos ?? 0,
        evidenciaHash: hito?.evidenciaHash ?? null
    };
}

export function mismaEntrega(a, b) {
    return !!a && !!b && ["estado", "indice", "estadoHito", "intentos", "evidenciaHash"].every((k) => a[k] === b[k]);
}

/** Criterio del hito según los metadatos ya verificados, o null si no se puede verificar. */
export function criterioVerificado(metadatos, indice) {
    return metadatos?.criterios?.[indice] || null;
}

/**
 * Calcula el SHA-256 del archivo (en el navegador, sin subirlo) y lo compara con el registrado.
 * @param {File|Blob|ArrayBuffer|Uint8Array} archivo
 * @param {string} hashRegistrado
 */
export async function comprobarIntegridad(archivo, hashRegistrado) {
    const hash = await calcularHash(archivo);
    return { hash, coincide: mismoHash(hash, hashRegistrado) };
}

/** El motivo del rechazo tiene que decir algo: los espacios no cuentan. */
export function motivoValido(motivo) {
    return String(motivo ?? "").trim().length > 0;
}

/**
 * Primer requisito que falta para poder aprobar, o null si ya se puede.
 * @param {{ hashArchivo: string|null, hashRegistrado: string, revisoCriterio: boolean, criterio: string|null, aceptaSinCriterio: boolean }} p
 */
export function faltaParaAprobar({ hashArchivo, hashRegistrado, revisoCriterio, criterio, aceptaSinCriterio }) {
    let codigo = null;
    if (!mismoHash(hashArchivo, hashRegistrado)) codigo = "HASH_NO_COINCIDE";
    else if (!revisoCriterio) codigo = "CRITERIO_SIN_REVISAR";
    else if (!criterio && !aceptaSinCriterio) codigo = "CRITERIO_SIN_CONFIRMAR";
    return codigo ? { codigo, mensaje: AVISOS[codigo] } : null;
}

/**
 * ¿La cuenta, como verificador designado, puede cancelar el proyecto por vencimiento?
 * El contrato lo permite en ejecución si venció el plazo del hito actual o de su revisión.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 * @param {{ id: number, estado: string, verificador: string }} proyecto
 * @param {string|null} cuenta
 */
export async function puedeCancelarPorVencimiento(api, proyecto, cuenta) {
    if (proyecto.estado !== "EnEjecucion" || !mismaDireccion(cuenta, proyecto.verificador)) return false;
    return api.hayVencimiento(proyecto.id);
}

/**
 * Cancela el proyecto por vencimiento; los aportantes podrán retirar el saldo no pagado.
 * Vuelve a comprobarlo todo antes de firmar, porque la pantalla puede estar desactualizada.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 * @param {number} id
 * @param {{ alEnviar?: (hash: string) => void }} [opciones]
 */
export async function cancelarPorVencimiento(api, id, opciones) {
    const [proyecto, cuenta] = await Promise.all([api.obtenerProyecto(id), api.obtenerCuenta()]);
    if (!cuenta) throw errorPropio("BILLETERA_NO_CONECTADA");
    if (!mismaDireccion(cuenta, proyecto.verificador)) throw errorContrato("SOLO_VERIFICADOR");
    if (proyecto.estado !== "EnEjecucion") throw errorContrato("NO_CANCELABLE");
    if (!await api.hayVencimiento(id)) throw errorContrato("SIN_CAUSAL_CANCELACION");
    return api.cancelar(id, opciones);
}

/**
 * Vuelve a leer el proyecto y el hito justo antes de firmar (la pantalla puede estar
 * desactualizada) y lanza si ya no se puede decidir sobre la entrega mostrada.
 */
async function comprobarAntesDeFirmar(api, id, vista) {
    const [proyecto, hitos, cuenta, ahora] = await Promise.all([
        api.obtenerProyecto(id),
        api.obtenerHitos(id),
        api.obtenerCuenta(),
        api.obtenerTiempo()
    ]);
    if (!cuenta) throw errorPropio("BILLETERA_NO_CONECTADA");
    const { caso } = estadoRevision({ proyecto, hitos, cuenta, ahora });
    if (caso === "no-designado") throw errorContrato("SOLO_VERIFICADOR");
    if (!mismaEntrega(vista, instantanea(proyecto, hitos))) throw errorRevision("DATOS_CAMBIARON");
    if (caso === "sin-revision") throw errorContrato("HITO_NO_EN_REVISION");
    if (caso === "vencida") throw errorContrato("PLAZO_REVISION_VENCIDO");
}

/**
 * Aprueba el hito actual y paga al ejecutor.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 * @param {{ id: number, vista: ReturnType<typeof instantanea>, hashArchivo: string|null, revisoCriterio: boolean, criterio: string|null, aceptaSinCriterio?: boolean }} decision
 * @param {{ alEnviar?: (hash: string) => void }} [opciones]
 */
export async function aprobarRevision(api, decision, opciones) {
    const { id, vista } = decision;
    const falta = faltaParaAprobar({ ...decision, hashRegistrado: vista.evidenciaHash });
    if (falta) throw errorRevision(falta.codigo);
    await comprobarAntesDeFirmar(api, id, vista);
    return api.aprobarHito(id, opciones);
}

/**
 * Rechaza la entrega actual con un motivo. No depende del archivo.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 * @param {{ id: number, vista: ReturnType<typeof instantanea>, motivo: string }} decision
 * @param {{ alEnviar?: (hash: string) => void }} [opciones]
 */
export async function rechazarRevision(api, { id, vista, motivo }, opciones) {
    if (!motivoValido(motivo)) throw errorContrato("MOTIVO_OBLIGATORIO");
    await comprobarAntesDeFirmar(api, id, vista);
    return api.rechazarHito(id, motivo.trim(), opciones);
}

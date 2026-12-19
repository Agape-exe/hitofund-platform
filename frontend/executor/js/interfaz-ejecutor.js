/**
 * Adaptación de las pantallas del Módulo 04 (Ejecutor) a la interfaz común
 * (frontend/shared/api/index.js).
 *
 * No agrega funcionalidad: reúne lo que las pantallas usaban del adaptador anterior
 * y que la interfaz común no entrega tal cual:
 * - clases CSS por estado (presentación del módulo 04);
 * - texto del rol;
 * - hora de la cadena para comparar plazos;
 * - proyecto con sus hitos en un solo objeto;
 * - descripción, nombres y criterios, que no están en el contrato sino en el JSON
 *   de metadatos (solo se usan si su SHA-256 coincide con `metadatosHash`);
 * - filas del historial a partir de los eventos.
 */

import { api, mismoHash } from "../../shared/api/index.js";
import { calcularHash } from "../../shared/evidence/hash.js";
import { formatearMontoToken } from "../../shared/evidence/money.js";

/** Clases CSS de `hitofund.css` para cada estado del proyecto (enum por nombre). */
export const CLASES_ESTADO_PROYECTO = Object.freeze({
    EsperandoVerificador: "status-waiting",
    Financiando: "status-funding",
    EnEjecucion: "status-active",
    Completado: "status-completed",
    Anulado: "status-void",
    Fallido: "status-failed",
    Cancelado: "status-cancelled"
});

/** Clases CSS de `hitofund.css` para cada estado del hito (enum por nombre). */
export const CLASES_ESTADO_HITO = Object.freeze({
    Pendiente: "milestone-pending",
    EnRevision: "milestone-review",
    Aprobado: "milestone-approved",
    Rechazado: "milestone-rejected"
});

/** Texto para mostrar el rol que devuelve `api.obtenerRol`. */
export const ETIQUETAS_ROL = Object.freeze({
    ejecutor: "Ejecutor",
    verificador: "Verificador",
    aportante: "Financiador",
    visitante: "Visitante"
});

/** Explorador de Sepolia, solo para el modo blockchain (en el mock no hay hashes reales). */
const EXPLORADOR_TX_SEPOLIA = "https://sepolia.etherscan.io/tx/";

/**
 * Hora de la cadena en segundos (en el mock, la hora simulada).
 * Si la billetera está en otra red, `obtenerTiempo` lanza RED_INCORRECTA: entonces se usa
 * el reloj local solo para poder seguir mostrando la página (las escrituras quedan bloqueadas).
 * @returns {Promise<number>}
 */
export async function ahoraCadena() {
    try {
        return await api.obtenerTiempo();
    } catch {
        return Math.floor(Date.now() / 1000);
    }
}

/**
 * Proyecto de la interfaz común con sus hitos en `hitos` (el contrato los entrega por separado).
 * @param {number} id
 */
export async function obtenerProyectoConHitos(id) {
    const proyecto = await api.obtenerProyecto(id);
    const hitos = await api.obtenerHitos(id);
    return { ...proyecto, hitos };
}

/**
 * Enlace al explorador para un hash de transacción, o null en el modo simulación.
 * @param {string} hash
 */
export function enlaceTransaccion(hash) {
    return api.modo === "blockchain" ? `${EXPLORADOR_TX_SEPOLIA}${hash}` : null;
}

// ---------------------------------------------------------------------------
// Metadatos (descripción, nombres y criterios)
// ---------------------------------------------------------------------------

/** Copias locales del JSON de metadatos generado al crear, por su hash: { [hash]: jsonExacto }. */
const CLAVE_COPIAS_METADATOS = "hitofund:ejecutor:metadatos";

function leerCopias() {
    try {
        const texto = globalThis.localStorage?.getItem(CLAVE_COPIAS_METADATOS);
        const copias = texto ? JSON.parse(texto) : {};
        return copias && typeof copias === "object" ? copias : {};
    } catch {
        return {};
    }
}

/**
 * Guarda en este navegador el texto EXACTO del JSON de metadatos, identificado por su hash.
 * La copia se asocia a un proyecto solo por ese hash (nunca por id): si los datos del mock se
 * reinician y otro proyecto recibe el mismo id, no la usa salvo que su `metadatosHash` coincida.
 * @param {string} hash
 * @param {string} jsonExacto
 */
export function guardarCopiaMetadatos(hash, jsonExacto) {
    try {
        const copias = leerCopias();
        copias[String(hash).toLowerCase()] = jsonExacto;
        globalThis.localStorage?.setItem(CLAVE_COPIAS_METADATOS, JSON.stringify(copias));
    } catch {
        // Sin localStorage o sin espacio: el detalle intentará leer metadatosURI.
    }
}

/** SHA-256 del texto, como bytes UTF-8 (los mismos bytes que se descargan y se publican en el Gist). */
function hashDeTexto(texto) {
    return calcularHash(new TextEncoder().encode(texto));
}

function urlHttp(url) {
    try {
        const u = new URL(String(url || "").trim());
        return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch {
        return null;
    }
}

/** Primero la copia local; si no existe o no coincide, el contenido de metadatosURI. */
async function textoVerificado(proyecto) {
    const copia = leerCopias()[String(proyecto.metadatosHash).toLowerCase()];
    if (typeof copia === "string" && mismoHash(await hashDeTexto(copia), proyecto.metadatosHash)) {
        return { texto: copia, origen: "copia-local" };
    }
    const url = urlHttp(proyecto.metadatosURI);
    if (!url) return null;
    try {
        const respuesta = await fetch(url);
        if (!respuesta.ok) return null;
        const bytes = new Uint8Array(await respuesta.arrayBuffer());
        if (!mismoHash(await calcularHash(bytes), proyecto.metadatosHash)) return null;
        return { texto: new TextDecoder().decode(bytes), origen: "enlace" };
    } catch {
        // Red, CORS (p. ej. Google Drive) o enlace inválido: se muestran los textos de respaldo.
        return null;
    }
}

/**
 * Datos del JSON de metadatos, SOLO si su SHA-256 coincide con `proyecto.metadatosHash`.
 * Acepta el formato del Módulo 04 (`hitofund-metadata-v1`: `criterioAceptacion`, `ejecutor.nombre`)
 * y el de los metadatos de ejemplo del mock (`hitos[].criterio`).
 * @param {{ metadatosURI: string, metadatosHash: string }} proyecto
 * @returns {Promise<null | { origen: string, descripcion: string, ejecutorNombre: string, ejecutorOrganizacion: string, criterios: string[] }>}
 */
export async function cargarMetadatos(proyecto) {
    const verificado = await textoVerificado(proyecto);
    if (!verificado) return null;
    let datos;
    try {
        datos = JSON.parse(verificado.texto);
    } catch {
        return null;
    }
    const texto = (v) => (typeof v === "string" ? v.trim() : "");
    return {
        origen: verificado.origen,
        descripcion: texto(datos?.descripcion),
        ejecutorNombre: texto(datos?.ejecutor?.nombre),
        ejecutorOrganizacion: texto(datos?.ejecutor?.organizacion),
        criterios: (Array.isArray(datos?.hitos) ? datos.hitos : []).map((h) => texto(h?.criterioAceptacion ?? h?.criterio))
    };
}

// ---------------------------------------------------------------------------
// Historial
// ---------------------------------------------------------------------------

function detalleEvento(ev) {
    const d = ev.datos || {};
    const hito = () => `Hito ${Number(d.indiceHito) + 1}`;
    switch (ev.nombre) {
        case "ProyectoCreado": return "Proyecto publicado en estado Esperando verificador";
        case "EncargoAceptado": return "Verificador designado aceptó el encargo";
        case "EncargoRechazado": return "Verificador designado rechazó el encargo";
        case "ProyectoAnulado": return "Proyecto anulado";
        case "AporteRealizado": return `Aporte de ${formatearMontoToken(d.monto)} (recaudado: ${formatearMontoToken(d.recaudado)})`;
        case "FinanciacionCompletada": return `Meta alcanzada (${formatearMontoToken(d.recaudado)})`;
        case "FinanciacionFallida": return `Financiación fallida (recaudado: ${formatearMontoToken(d.recaudado)})`;
        case "EvidenciaPresentada": return `${hito()} enviado a revisión (intento #${d.intento})`;
        case "HitoAprobado": return `${hito()} aprobado — Pago liberado: ${formatearMontoToken(d.monto)}`;
        case "HitoRechazado": return `${hito()} rechazado: ${d.motivo}`;
        case "ProyectoCompletado": return `Proyecto completado (pagado: ${formatearMontoToken(d.pagado)})`;
        case "ProyectoCancelado": return `Proyecto cancelado — Saldo reembolsable: ${formatearMontoToken(d.saldoReembolsable)}`;
        case "ReembolsoRetirado": return `Reembolso retirado: ${formatearMontoToken(d.monto)}`;
        default: return ev.nombre;
    }
}

/**
 * Filas del historial del proyecto (la más reciente primero), con la forma que usaba la pantalla:
 * `{ tipo, detalle, fecha, hash }`.
 * @param {number} idProyecto
 */
export async function obtenerTransacciones(idProyecto) {
    const eventos = await api.obtenerHistorial({ idProyecto });
    return eventos
        .map((ev) => ({ tipo: ev.nombre, detalle: detalleEvento(ev), fecha: ev.timestamp, hash: ev.hashTx }))
        .reverse();
}

/**
 * Historial de decisiones del verificador (Módulo 05, parte 3): qué eventos cuentan como decisión,
 * en qué orden y cómo se filtran. No toca el DOM y recibe la `api` por parámetro, para probarse
 * con el mock.
 */

/** Tipos de decisión, con el evento del contrato que los registra y el texto para mostrarlos. */
export const DECISIONES = Object.freeze({
    encargoAceptado: { evento: "EncargoAceptado", etiqueta: "Encargo aceptado" },
    encargoRechazado: { evento: "EncargoRechazado", etiqueta: "Encargo rechazado" },
    hitoAprobado: { evento: "HitoAprobado", etiqueta: "Hito aprobado" },
    hitoRechazado: { evento: "HitoRechazado", etiqueta: "Hito rechazado" }
});

// `ProyectoAnulado` no está en la lista a propósito: también lo emiten la anulación por plazo
// vencido y la del ejecutor. El rechazo del verificador se reconoce por `EncargoRechazado`.
const TIPO_POR_EVENTO = new Map(Object.entries(DECISIONES).map(([tipo, d]) => [d.evento, tipo]));

/**
 * Filas del historial, de la más reciente a la más antigua.
 *
 * `HitoAprobado` y `HitoRechazado` no llevan la dirección del verificador, así que las decisiones
 * se reconocen por el proyecto: solo su verificador designado puede tomarlas.
 *
 * @param {import("../../shared/api/interfaz.js").Evento[]} eventos En orden cronológico.
 * @param {object[]} proyectos Los proyectos en los que la cuenta es verificador.
 */
export function filasDecisiones(eventos, proyectos) {
    const propios = new Map(proyectos.map((p) => [p.id, p]));
    const filas = [];
    for (const ev of eventos) {
        const tipo = ev.contrato === "HitoFund" ? TIPO_POR_EVENTO.get(ev.nombre) : undefined;
        const proyecto = propios.get(ev.idProyecto);
        if (!tipo || !proyecto) continue;
        filas.push({
            tipo,
            idProyecto: proyecto.id,
            proyecto,
            indiceHito: ev.datos.indiceHito ?? null,
            entregable: "",
            monto: tipo === "hitoAprobado" ? ev.datos.monto : null,
            motivo: tipo === "hitoRechazado" ? ev.datos.motivo : "",
            fecha: ev.timestamp,
            hash: ev.hashTx
        });
    }
    // Se invierte el orden de la cadena en vez de ordenar por fecha: dos eventos pueden
    // compartir bloque y, por tanto, fecha.
    return filas.reverse();
}

/**
 * @param {ReturnType<typeof filasDecisiones>} filas
 * @param {{ idProyecto?: number|null, tipo?: string }} [filtro] Vacío o nulo: sin filtrar.
 */
export function filtrarFilas(filas, { idProyecto = null, tipo = "" } = {}) {
    return filas.filter((f) =>
        (!idProyecto || f.idProyecto === idProyecto)
        && (!tipo || f.tipo === tipo));
}

/** Proyectos que aparecen en las filas, sin repetir, para el filtro. */
export function proyectosConDecisiones(filas) {
    return [...new Map(filas.map((f) => [f.idProyecto, f.proyecto])).values()]
        .sort((a, b) => a.id - b.id);
}

/**
 * Decisiones de la cuenta conectada como verificador, con el entregable de cada hito.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 */
export async function cargarHistorial(api) {
    const { comoVerificador } = await api.misProyectos();
    if (comoVerificador.length === 0) return [];
    // Una sola lectura de todos los eventos: en la cadena cada llamada recorre todos los bloques.
    const filas = filasDecisiones(await api.obtenerHistorial(), comoVerificador);

    const conHito = [...new Set(filas.filter((f) => f.indiceHito !== null).map((f) => f.idProyecto))];
    const hitos = new Map(await Promise.all(conHito.map(async (id) => [id, await api.obtenerHitos(id)])));
    return filas.map((f) => f.indiceHito === null
        ? f
        : { ...f, entregable: hitos.get(f.idProyecto)[f.indiceHito]?.entregable ?? "" });
}

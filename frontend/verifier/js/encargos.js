/**
 * Reglas de lectura del Módulo 05 (Verificador): agrupar los encargos y saber qué acciones
 * ofrecer. No toca el DOM y recibe la `api` por parámetro, para probarse con el mock.
 *
 * El contrato es quien valida; aquí se replican las condiciones solo para no pedir
 * firmas que fallarían.
 */

import { errorContrato, mismaDireccion } from "../../shared/api/index.js";

/** Grupos del panel "Mis encargos", en el orden en que se muestran. */
export const GRUPOS = Object.freeze(["aceptacion", "revision", "resto"]);

/**
 * En qué grupo va un encargo y con qué texto de situación.
 * @param {object} proyecto
 * @param {object[]} hitos
 * @param {number} ahora Hora de la cadena en segundos.
 * @returns {{ grupo: "aceptacion"|"revision"|"resto", aviso: string, limite: number|null }}
 */
export function situacionEncargo(proyecto, hitos, ahora) {
    if (proyecto.estado === "EsperandoVerificador") {
        const limite = proyecto.fechaLimiteAceptacion;
        const aviso = ahora <= limite
            ? "Espera tu aceptación"
            : "Plazo de aceptación vencido";
        return { grupo: "aceptacion", aviso, limite };
    }
    const hito = hitos[proyecto.hitoActual];
    if (proyecto.estado === "EnEjecucion" && hito?.estado === "EnRevision") {
        const limite = hito.fechaEnvio + proyecto.plazoRevision;
        const numero = proyecto.hitoActual + 1;
        return ahora <= limite
            ? { grupo: "revision", aviso: `Hito ${numero} por revisar`, limite }
            : { grupo: "resto", aviso: `Venció el plazo para revisar el hito ${numero}`, limite };
    }
    return { grupo: "resto", aviso: "", limite: null };
}

/**
 * @param {Array<{ proyecto: object, hitos: object[] }>} encargos
 * @param {number} ahora
 */
export function clasificarEncargos(encargos, ahora) {
    const grupos = { aceptacion: [], revision: [], resto: [] };
    for (const e of encargos) {
        const situacion = situacionEncargo(e.proyecto, e.hitos, ahora);
        grupos[situacion.grupo].push({ ...e, situacion });
    }
    return grupos;
}

/**
 * Proyectos en los que la cuenta conectada es verificador, con sus hitos.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 */
export async function cargarEncargos(api) {
    const { comoVerificador } = await api.misProyectos();
    return Promise.all(comoVerificador.map(async (proyecto) => ({
        proyecto,
        hitos: await api.obtenerHitos(proyecto.id)
    })));
}

/**
 * Qué puede hacer la cuenta con el encargo. Solo hay acciones mientras espera verificador.
 * Cerrar un encargo vencido lo puede hacer cualquier cuenta conectada.
 * @param {{ proyecto: object, cuenta: string|null, ahora: number }} p
 * @returns {{ aceptar: boolean, rechazar: boolean, resolver: boolean, nota: string }}
 */
export function accionesEncargo({ proyecto, cuenta, ahora }) {
    const nada = { aceptar: false, rechazar: false, resolver: false, nota: "" };
    if (proyecto.estado !== "EsperandoVerificador") return nada;
    if (!cuenta) return { ...nada, nota: "Conecta tu billetera para responder este encargo." };
    if (ahora > proyecto.fechaLimiteAceptacion) {
        return {
            ...nada,
            resolver: true,
            nota: "El plazo para aceptar venció sin respuesta del verificador, así que ya no se puede aceptar ni rechazar. Puedes cerrar el encargo: el proyecto quedará anulado."
        };
    }
    if (!mismaDireccion(cuenta, proyecto.verificador)) {
        return { ...nada, nota: "Solo el verificador designado puede aceptar o rechazar este encargo." };
    }
    return { ...nada, aceptar: true, rechazar: true };
}

/**
 * Motivos de conflicto de intereses de la cuenta conectada.
 * @param {{ proyecto: object, cuenta: string|null, aportes: Array<{ direccion: string, monto: bigint }> }} p
 * @returns {string[]}
 */
export function conflictoIntereses({ proyecto, cuenta, aportes }) {
    if (!cuenta) return [];
    const motivos = [];
    if (mismaDireccion(cuenta, proyecto.ejecutor)) motivos.push("ejecutor");
    if (aportes.some((a) => a.monto > 0n && mismaDireccion(a.direccion, cuenta))) motivos.push("aportante");
    return motivos;
}

const METODOS = Object.freeze({
    aceptar: "aceptarVerificador",
    rechazar: "rechazarEncargo",
    resolver: "resolverAceptacionVencida"
});

/**
 * Vuelve a leer el proyecto y la hora de la cadena (la pantalla puede estar desactualizada)
 * y solo entonces pide la firma.
 * @param {import("../../shared/api/interfaz.js").HitoFundApi} api
 * @param {"aceptar"|"rechazar"|"resolver"} accion
 * @param {number} id
 * @param {{ alEnviar?: (hash: string) => void }} [opciones]
 */
export async function ejecutarAccion(api, accion, id, opciones) {
    const [proyecto, cuenta, ahora] = await Promise.all([
        api.obtenerProyecto(id),
        api.obtenerCuenta(),
        api.obtenerTiempo()
    ]);
    if (proyecto.estado !== "EsperandoVerificador") throw errorContrato("ESTADO_NO_PERMITIDO");
    if (cuenta && !accionesEncargo({ proyecto, cuenta, ahora })[accion]) {
        if (accion === "resolver") throw errorContrato("PLAZO_ACEPTACION_VIGENTE");
        if (!mismaDireccion(cuenta, proyecto.verificador)) throw errorContrato("SOLO_VERIFICADOR");
        throw errorContrato("PLAZO_ACEPTACION_VENCIDO");
    }
    // Sin cuenta, el adaptador responde BILLETERA_NO_CONECTADA.
    return api[METODOS[accion]](id, opciones);
}

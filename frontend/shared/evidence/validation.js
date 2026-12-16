/**
 * Validaciones de negocio para el Módulo 04 (Ejecutor, Proyectos, Hitos y Evidencias).
 * Alineado estrictamente con las reglas de `HitoFund.sol` y la especificación del Módulo 04.
 */

import { intentarParsearMontoToken, formatearMontoToken } from "./money.js";

export const MAX_HITOS = 10;
export const MIN_HITOS = 1;
export const DIRECCION_CERO = "0x0000000000000000000000000000000000000000";
export const HASH_CERO = "0x0000000000000000000000000000000000000000000000000000000000000000";

/**
 * Valida formato de dirección Ethereum (0x + 40 caracteres hexadecimales).
 * @param {string} direccion
 * @returns {boolean}
 */
export function esDireccionEthereumValida(direccion) {
    return typeof direccion === "string" && /^0x[0-9a-fA-F]{40}$/.test(direccion.trim());
}

/**
 * Valida formato de hash bytes32 (0x + 64 caracteres hexadecimales) no nulo.
 * @param {string} hash
 * @returns {boolean}
 */
export function esHashBytes32Valido(hash) {
    return typeof hash === "string"
        && /^0x[0-9a-fA-F]{64}$/.test(hash.trim())
        && hash.trim().toLowerCase() !== HASH_CERO;
}

/**
 * Valida que el enlace sea una URL HTTPS válida (recomendado Google Drive).
 * @param {string} enlace
 * @returns {{ valido: boolean, esDrive: boolean, motivo?: string }}
 */
export function validarEnlaceDrive(enlace) {
    const limpio = String(enlace || "").trim();
    if (!limpio) {
        return { valido: false, esDrive: false, motivo: "El enlace de Google Drive es obligatorio." };
    }
    try {
        const url = new URL(limpio);
        if (url.protocol !== "https:" && url.protocol !== "http:") {
            return { valido: false, esDrive: false, motivo: "El enlace debe comenzar con https://." };
        }
        const host = url.hostname.toLowerCase();
        const esDrive = host.includes("drive.google.com") || host.includes("docs.google.com");
        return { valido: true, esDrive };
    } catch {
        return { valido: false, esDrive: false, motivo: "El enlace ingresado no es una URL válida." };
    }
}

/**
 * Convierte una fecha (ISO string, timestamp segundos o Date) a timestamp Unix en segundos.
 * Devuelve null si es inválida.
 * @param {string|number|Date} fecha
 * @returns {number|null}
 */
export function aTimestampSegundos(fecha) {
    if (fecha === null || fecha === undefined || fecha === "") return null;
    if (typeof fecha === "number") {
        if (!Number.isFinite(fecha) || fecha <= 0) return null;
        return Math.floor(fecha);
    }
    const parsed = Date.parse(String(fecha));
    if (Number.isNaN(parsed)) return null;
    return Math.floor(parsed / 1000);
}

/**
 * Valida todos los campos del formulario de creación de proyecto y sus hitos.
 *
 * @param {object} datos
 * @param {Array<object>} hitos
 * @param {string|null} cuentaConectada
 * @param {number} [ahoraSegundos]
 * @returns {{ valido: boolean, errores: string[], erroresPorCampo: Record<string, string>, resumenHitos: { sumaUnidades: bigint, metaUnidades: bigint, diferenciaUnidades: bigint } }}
 */
export function validarProyectoYHitos(datos, hitos, cuentaConectada, ahoraSegundos = Math.floor(Date.now() / 1000)) {
    const errores = [];
    const erroresPorCampo = {};

    const marcar = (campo, mensaje) => {
        errores.push(mensaje);
        if (!erroresPorCampo[campo]) {
            erroresPorCampo[campo] = mensaje;
        }
    };

    // 1. Cuenta conectada y rol del ejecutor
    if (!esDireccionEthereumValida(cuentaConectada)) {
        marcar("cuenta", "Debes conectar una billetera Ethereum válida para publicar como ejecutor.");
    } else if (
        datos.ejecutorDireccion &&
        esDireccionEthereumValida(datos.ejecutorDireccion) &&
        datos.ejecutorDireccion.trim().toLowerCase() !== cuentaConectada.trim().toLowerCase()
    ) {
        marcar("ejecutorDireccion", "La cuenta conectada no coincide con la dirección del ejecutor.");
    }

    // 2. Información general
    if (!String(datos.titulo || "").trim()) {
        marcar("titulo", "El título del proyecto es obligatorio.");
    }

    if (datos.categoria === "" || datos.categoria === null || datos.categoria === undefined || Number.isNaN(Number(datos.categoria))) {
        marcar("categoria", "Selecciona una categoría válida.");
    }

    if (!String(datos.descripcion || "").trim()) {
        marcar("descripcion", "La descripción del proyecto es obligatoria.");
    }

    if (!String(datos.ejecutorNombre || "").trim()) {
        marcar("ejecutorNombre", "El nombre del ejecutor es obligatorio.");
    }

    if (!String(datos.ejecutorOrganizacion || "").trim()) {
        marcar("ejecutorOrganizacion", "La organización del ejecutor es obligatoria.");
    }

    // 3. Verificador
    const verificador = String(datos.verificadorDireccion || "").trim();
    if (!esDireccionEthereumValida(verificador)) {
        marcar("verificadorDireccion", "La dirección Ethereum del verificador no tiene un formato válido (0x + 40 hex).");
    } else if (verificador.toLowerCase() === DIRECCION_CERO) {
        marcar("verificadorDireccion", "La dirección del verificador no puede ser la dirección cero.");
    } else if (esDireccionEthereumValida(cuentaConectada) && verificador.toLowerCase() === cuentaConectada.trim().toLowerCase()) {
        marcar("verificadorDireccion", "El verificador debe ser distinto del ejecutor.");
    }

    // 4. Meta total
    const metaUnidades = intentarParsearMontoToken(datos.meta);
    if (metaUnidades === null || metaUnidades <= 0n) {
        marcar("meta", "La meta total debe ser un monto positivo válido (máximo 6 decimales).");
    }

    // 5. Fechas y plazos (contrato HitoFund.sol)
    const tsAceptacion = aTimestampSegundos(datos.fechaLimiteAceptacion);
    const tsFinanciacion = aTimestampSegundos(datos.fechaLimiteFinanciacion);
    const plazoRevision = Number(datos.plazoRevisionSegundos);

    if (tsAceptacion === null || tsAceptacion <= ahoraSegundos) {
        marcar("fechaLimiteAceptacion", "La fecha límite de aceptación del verificador debe ser futura.");
    }

    if (tsFinanciacion === null || tsFinanciacion <= ahoraSegundos) {
        marcar("fechaLimiteFinanciacion", "La fecha límite de financiación debe ser válida y futura.");
    } else if (tsAceptacion !== null && tsFinanciacion <= tsAceptacion) {
        marcar("fechaLimiteFinanciacion", "La fecha límite de financiación debe ser posterior a la fecha límite de aceptación.");
    }

    if (!Number.isInteger(plazoRevision) || plazoRevision <= 0) {
        marcar("plazoRevisionSegundos", "El plazo de revisión del verificador debe ser un entero positivo en segundos.");
    }

    // 6. Hitos (1 a 10, positivos, fechas ordenadas > fechaLimiteFinanciacion, suma == meta)
    const listaHitos = Array.isArray(hitos) ? hitos : [];
    if (listaHitos.length < MIN_HITOS) {
        marcar("hitos", "El proyecto debe tener al menos 1 hito.");
    } else if (listaHitos.length > MAX_HITOS) {
        marcar("hitos", `El proyecto no puede superar los ${MAX_HITOS} hitos.`);
    }

    let sumaUnidades = 0n;
    let fechaAnterior = tsFinanciacion;

    listaHitos.forEach((hito, idx) => {
        const num = idx + 1;
        if (!String(hito.entregable || "").trim()) {
            marcar(`hito_${idx}_entregable`, `Hito ${num}: el nombre o entregable es obligatorio.`);
        }
        if (!String(hito.criterioAceptacion || "").trim()) {
            marcar(`hito_${idx}_criterio`, `Hito ${num}: el criterio de aceptación es obligatorio.`);
        }

        const montoHito = intentarParsearMontoToken(hito.monto);
        if (montoHito === null || montoHito <= 0n) {
            marcar(`hito_${idx}_monto`, `Hito ${num}: el monto asignado debe ser positivo.`);
        } else {
            sumaUnidades += montoHito;
        }

        const tsHito = aTimestampSegundos(hito.fechaLimite);
        if (tsHito === null || tsHito <= ahoraSegundos) {
            marcar(`hito_${idx}_fecha`, `Hito ${num}: la fecha límite es inválida o está en el pasado.`);
        } else if (fechaAnterior !== null && tsHito <= fechaAnterior) {
            marcar(
                `hito_${idx}_fecha`,
                idx === 0
                    ? `Hito 1: la fecha límite debe ser posterior al cierre de financiación.`
                    : `Hito ${num}: las fechas de los hitos deben estar en orden cronológico estricto.`
            );
        }
        if (tsHito !== null) {
            fechaAnterior = tsHito;
        }
    });

    const metaValida = metaUnidades ?? 0n;
    if (listaHitos.length >= MIN_HITOS && listaHitos.length <= MAX_HITOS && metaValida > 0n && sumaUnidades !== metaValida) {
        const diff = metaValida - sumaUnidades;
        const msg = diff > 0n
            ? `La suma de los hitos (${formatearMontoToken(sumaUnidades)}) es menor a la meta. Falta asignar ${formatearMontoToken(diff)}.`
            : `La suma de los hitos (${formatearMontoToken(sumaUnidades)}) excede la meta por ${formatearMontoToken(-diff)}.`;
        marcar("hitosSuma", msg);
    }

    return {
        valido: errores.length === 0,
        errores,
        erroresPorCampo,
        resumenHitos: {
            sumaUnidades,
            metaUnidades: metaValida,
            diferenciaUnidades: metaValida - sumaUnidades
        }
    };
}

/**
 * Evalúa si la cuenta conectada puede presentar (o reenviar) evidencia para un hito específico.
 * Refleja exactamente las precondiciones de `HitoFund.presentarEvidencia()`.
 * Recibe el proyecto y el hito tal como los entrega la interfaz común (frontend/shared/api/index.js),
 * con los enums por nombre ('EnEjecucion', 'EnRevision'...). Para comparar plazos, pasa en
 * `ahoraSegundos` la hora de `api.obtenerTiempo()`.
 *
 * @param {object} proyecto
 * @param {object} hito
 * @param {number} indiceHito
 * @param {string|null} cuentaConectada
 * @param {number} [ahoraSegundos]
 * @returns {{ permitido: boolean, esReenvio: boolean, motivo: string }}
 */
export function puedePresentarEvidencia(
    proyecto,
    hito,
    indiceHito,
    cuentaConectada,
    ahoraSegundos = Math.floor(Date.now() / 1000)
) {
    if (!proyecto || !hito) {
        return { permitido: false, esReenvio: false, motivo: "Proyecto o hito no encontrado." };
    }
    if (!esDireccionEthereumValida(cuentaConectada)) {
        return { permitido: false, esReenvio: false, motivo: "Conecta la billetera del ejecutor para operar." };
    }
    if (proyecto.ejecutor.toLowerCase() !== cuentaConectada.trim().toLowerCase()) {
        return { permitido: false, esReenvio: false, motivo: "Solo el ejecutor del proyecto puede presentar evidencias." };
    }
    if (proyecto.estado !== "EnEjecucion") {
        return { permitido: false, esReenvio: false, motivo: "El proyecto debe estar en estado 'En ejecución' para presentar evidencias." };
    }
    if (Number(indiceHito) !== Number(proyecto.hitoActual)) {
        return { permitido: false, esReenvio: false, motivo: "Solo se puede presentar evidencia para el hito actual. No se permiten hitos futuros ni ya aprobados." };
    }
    if (hito.estado === "EnRevision") {
        return { permitido: false, esReenvio: false, motivo: "Ya existe una revisión vigente para este hito. Espera la decisión del verificador." };
    }
    if (hito.estado === "Aprobado") {
        return { permitido: false, esReenvio: false, motivo: "Este hito ya fue aprobado y pagado." };
    }
    if (ahoraSegundos > Number(hito.fechaLimite)) {
        return { permitido: false, esReenvio: false, motivo: "El plazo de entrega de este hito ha vencido." };
    }

    const esReenvio = hito.estado === "Rechazado";
    return {
        permitido: true,
        esReenvio,
        motivo: esReenvio
            ? "El hito fue rechazado previamente. Puedes corregir y reenviar la evidencia."
            : "Hito habilitado para presentar evidencia."
    };
}

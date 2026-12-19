/**
 * Utilidad compartida de hashing SHA-256 y metadatos JSON para HitoFund.
 * Reutilizable por el Módulo 04 (Ejecutor) y el Módulo 05 (Verificador).
 *
 * Regla crítica:
 * - El cálculo se realiza exclusivamente sobre los bytes originales del archivo
 *   o los bytes UTF-8 exactos del JSON de metadatos mediante Web Crypto API.
 * - Nunca se calcula sobre el nombre del archivo ni representaciones visuales.
 */

/**
 * Límite máximo recomendado para calcular SHA-256 en el navegador (50 MiB).
 * Justificación: Web Crypto API (`crypto.subtle.digest`) no soporta streaming incremental en
 * navegadores y requiere cargar un único ArrayBuffer en memoria. Limitar a 50 MiB evita
 * bloqueos o agotamiento de memoria en la pestaña sin alterar el algoritmo SHA-256.
 */
export const MAX_TAMANO_EVIDENCIA_BYTES = 50 * 1024 * 1024;

/**
 * Valida que el archivo no supere el límite de tamaño antes de leerlo en memoria.
 * @param {File|Blob|ArrayBuffer|Uint8Array} archivo
 * @param {number} [maxBytes]
 * @returns {{ valido: boolean, tamanoBytes: number, motivo?: string }}
 */
export function validarTamanoArchivo(archivo, maxBytes = MAX_TAMANO_EVIDENCIA_BYTES) {
    if (archivo === null || archivo === undefined) {
        return { valido: false, tamanoBytes: 0, motivo: "No se proporcionó ningún archivo." };
    }
    const tamano = typeof archivo.size === "number"
        ? archivo.size
        : typeof archivo.byteLength === "number"
            ? archivo.byteLength
            : 0;
    if (tamano > maxBytes) {
        const mbArchivo = (tamano / (1024 * 1024)).toFixed(2);
        const mbMax = (maxBytes / (1024 * 1024)).toFixed(0);
        return {
            valido: false,
            tamanoBytes: tamano,
            motivo: `El archivo (${mbArchivo} MiB) supera el límite máximo permitido de ${mbMax} MiB para cálculo SHA-256 en el navegador.`
        };
    }
    return { valido: true, tamanoBytes: tamano };
}

/**
 * Verifica que Web Crypto API (`crypto.subtle.digest`) esté disponible.
 * @returns {SubtleCrypto}
 */
function obtenerSubtleCrypto() {
    const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
    if (!cryptoObj || !cryptoObj.subtle || typeof cryptoObj.subtle.digest !== "function") {
        throw new Error(
            "Web Crypto API (crypto.subtle) no está disponible en este entorno. " +
            "Ejecuta la aplicación mediante Live Server (http://localhost o https://)."
        );
    }
    return cryptoObj.subtle;
}

/**
 * Convierte un ArrayBuffer en cadena hexadecimal en minúsculas con prefijo 0x (66 caracteres totales).
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export function bufferAHexBytes32(buffer) {
    const bytes = new Uint8Array(buffer);
    let hex = "0x";
    for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
}

/**
 * Lee los bytes crudos de File, Blob, ArrayBuffer o Uint8Array.
 * @param {File|Blob|ArrayBuffer|Uint8Array} archivo
 * @returns {Promise<{ bytes: ArrayBuffer, tamano: number, nombre: string }>}
 */
async function leerBytesArchivo(archivo) {
    if (archivo === null || archivo === undefined) {
        throw new Error("No se proporcionó ningún archivo para calcular el hash.");
    }

    if (archivo instanceof ArrayBuffer) {
        return { bytes: archivo, tamano: archivo.byteLength, nombre: "buffer" };
    }

    if (ArrayBuffer.isView(archivo)) {
        const copia = archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength);
        return { bytes: copia, tamano: copia.byteLength, nombre: "typed-array" };
    }

    if (typeof archivo.arrayBuffer === "function") {
        const check = validarTamanoArchivo(archivo);
        if (!check.valido) {
            throw new Error(check.motivo);
        }
        try {
            const bytes = await archivo.arrayBuffer();
            return {
                bytes,
                tamano: bytes.byteLength,
                nombre: typeof archivo.name === "string" ? archivo.name : "archivo"
            };
        } catch (err) {
            throw new Error(`No se pudo leer el contenido del archivo: ${err.message}`);
        }
    }

    throw new Error("Tipo de entrada no soportado para calcularHash(archivo). Se esperaba File, Blob, ArrayBuffer o Uint8Array.");
}

/**
 * Calcula el SHA-256 de los bytes originales de un archivo y devuelve `0x` + 64 caracteres hexadecimales.
 * Maneja archivos vacíos (0 bytes), errores de lectura y entornos sin soporte Web Crypto.
 *
 * @param {File|Blob|ArrayBuffer|Uint8Array} archivo
 * @returns {Promise<string>} Hash de 32 bytes en formato `0x` + 64 hex.
 */
export async function calcularHash(archivo) {
    const subtle = obtenerSubtleCrypto();
    const { bytes } = await leerBytesArchivo(archivo);
    const digest = await subtle.digest("SHA-256", bytes);
    return bufferAHexBytes32(digest);
}

/**
 * Versión detallada de `calcularHash` que informa además el tamaño en bytes y si el archivo está vacío.
 * Útil para mostrar advertencias en la interfaz antes de enviar la transacción.
 *
 * @param {File|Blob|ArrayBuffer|Uint8Array} archivo
 * @returns {Promise<{ hash: string, hashSinPrefijo: string, tamanoBytes: number, vacio: boolean }>}
 */
export async function calcularHashDetallado(archivo) {
    const subtle = obtenerSubtleCrypto();
    const { bytes, tamano } = await leerBytesArchivo(archivo);
    const digest = await subtle.digest("SHA-256", bytes);
    const hash = bufferAHexBytes32(digest);
    return {
        hash,
        hashSinPrefijo: hash.slice(2),
        tamanoBytes: tamano,
        vacio: tamano === 0
    };
}

/**
 * Calcula el SHA-256 de los bytes UTF-8 exactos de una cadena de texto (por ejemplo, JSON de metadatos).
 *
 * @param {string} texto
 * @returns {Promise<string>} Hash `0x` + 64 hex.
 */
export async function calcularHashTextoUTF8(texto) {
    if (typeof texto !== "string") {
        throw new Error("Se esperaba una cadena de texto para calcular el hash UTF-8.");
    }
    const encoder = new TextEncoder();
    const bytes = encoder.encode(texto);
    return calcularHash(bytes);
}

/**
 * Construye el objeto estructurado de metadatos del proyecto conforme a la especificación del Módulo 04.
 *
 * @param {object} params
 * @returns {object}
 */
export function construirMetadatosProyecto(params) {
    return {
        esquema: "hitofund-metadata-v1",
        titulo: String(params.titulo || "").trim(),
        descripcion: String(params.descripcion || "").trim(),
        categoria: String(params.categoriaLabel || params.categoria || "").trim(),
        categoriaId: Number(params.categoria ?? 0),
        ejecutor: {
            nombre: String(params.ejecutorNombre || "").trim(),
            organizacion: String(params.ejecutorOrganizacion || "").trim(),
            direccion: String(params.ejecutorDireccion || "").trim()
        },
        verificador: {
            direccion: String(params.verificadorDireccion || "").trim()
        },
        financiamiento: {
            tokenSimbolo: "htPEN",
            decimales: 6,
            metaTokens: String(params.metaTokens || "0"),
            metaUnidadesMinimas: String(params.metaUnidadesMinimas || "0"),
            fechaLimiteAceptacion: Number(params.fechaLimiteAceptacion || 0),
            fechaLimiteFinanciacion: Number(params.fechaLimiteFinanciacion || 0),
            plazoRevisionSegundos: Number(params.plazoRevisionSegundos || 0)
        },
        hitos: (params.hitos || []).map((h, idx) => ({
            orden: idx + 1,
            indiceContrato: idx,
            entregable: String(h.entregable || "").trim(),
            montoTokens: String(h.montoTokens || "0"),
            montoUnidadesMinimas: String(h.montoUnidadesMinimas || "0"),
            fechaLimite: Number(h.fechaLimite || 0),
            criterioAceptacion: String(h.criterioAceptacion || "").trim()
        })),
        generadoEn: params.generadoEn || new Date().toISOString()
    };
}

/**
 * Serializa el objeto de metadatos y calcula su hash SHA-256 sobre los bytes UTF-8 exactos.
 * El string `jsonExacto` retornado NO debe modificarse antes de guardarse en Drive.
 *
 * @param {object} metadatosObjeto
 * @returns {Promise<{ jsonExacto: string, hash: string, tamanoBytes: number }>}
 */
export async function generarMetadatosYHash(metadatosObjeto) {
    const jsonExacto = JSON.stringify(metadatosObjeto, null, 2);
    const bytes = new TextEncoder().encode(jsonExacto);
    const hash = await calcularHash(bytes);
    return {
        jsonExacto,
        hash,
        tamanoBytes: bytes.byteLength
    };
}

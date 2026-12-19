/**
 * Punto de entrada de la utilidad compartida de evidencias, hash SHA-256 y validaciones.
 */
export {
    MAX_TAMANO_EVIDENCIA_BYTES,
    validarTamanoArchivo,
    calcularHash,
    calcularHashDetallado,
    calcularHashTextoUTF8,
    bufferAHexBytes32,
    construirMetadatosProyecto,
    generarMetadatosYHash
} from "./hash.js";

export {
    TOKEN_DECIMALES,
    TOKEN_FACTOR,
    TOKEN_SIMBOLO,
    parsearMontoToken,
    intentarParsearMontoToken,
    unidadesADecimal,
    formatearMontoToken,
    sumarMontos
} from "./money.js";

export {
    MAX_HITOS,
    MIN_HITOS,
    MAX_PLAZO_REVISION_DIAS,
    MAX_PLAZO_REVISION_SEGUNDOS,
    MAX_HORIZONTE_SEGUNDOS,
    HOSTS_GOOGLE_DRIVE,
    HOST_GIST_RAW,
    DIRECCION_CERO,
    HASH_CERO,
    esDireccionEthereumValida,
    esHashBytes32Valido,
    validarEnlaceDrive,
    validarEnlaceMetadatos,
    aTimestampSegundos,
    validarProyectoYHitos,
    puedePresentarEvidencia
} from "./validation.js";

export { escapeHtml } from "./html.js";

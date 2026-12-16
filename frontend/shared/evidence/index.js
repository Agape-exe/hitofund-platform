/**
 * Punto de entrada de la utilidad compartida de evidencias, hash SHA-256 y validaciones.
 */
export {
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
    DIRECCION_CERO,
    HASH_CERO,
    esDireccionEthereumValida,
    esHashBytes32Valido,
    validarEnlaceDrive,
    aTimestampSegundos,
    validarProyectoYHitos,
    puedePresentarEvidencia
} from "./validation.js";

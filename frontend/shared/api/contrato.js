// @ts-check
/**
 * HitoFund · todo lo que depende de los contratos Solidity.
 *
 * Base: versión PROVISIONAL de HitoFund.sol, HitoFundTypes.sol y HitoFundToken.sol
 * (Estudiante 1). Cuando llegue la versión oficial, compara este archivo con ella:
 * el orden de los enums, los textos de `require` y los nombres de eventos deben
 * coincidir exactamente. El otro archivo que depende del contrato es
 * frontend/shared/mocks/motor-contrato.js.
 *
 * @module shared/api/contrato
 */

/** Identifica la versión de los contratos de la que depende esta interfaz. */
export const VERSION_CONTRATO = 'provisional-2026-12-16';

// ---------------------------------------------------------------------------
// Red
// ---------------------------------------------------------------------------

/** Red en la que vive HitoFund. */
export const RED_ESPERADA = Object.freeze({
  chainId: 11155111,
  chainIdHex: '0xaa36a7',
  nombre: 'Sepolia',
});

// ---------------------------------------------------------------------------
// Token htPEN (HitoFundToken.sol)
// ---------------------------------------------------------------------------

export const TOKEN = Object.freeze({
  nombre: 'HitoFund Sol de Prueba',
  simbolo: 'htPEN',
  /** decimals() = 6 → 1 htPEN = 1_000_000 unidades mínimas. */
  decimales: 6,
  /** CANTIDAD_FAUCET = 5_000 * 10**6 */
  cantidadFaucet: 5_000n * 10n ** 6n,
  /** ESPERA_FAUCET = 24 hours (segundos) */
  esperaFaucet: 24 * 60 * 60,
});

/** 1 htPEN en unidades mínimas. */
export const UNIDAD_TOKEN = 10n ** BigInt(TOKEN.decimales);

/** Decimales de ETH (wei). */
export const DECIMALES_ETH = 18;

// ---------------------------------------------------------------------------
// HitoFund.sol
// ---------------------------------------------------------------------------

/** MAX_HITOS */
export const MAX_HITOS = 10;

/** bytes32 vacío, como lo devuelve el contrato cuando no hay hash. */
export const HASH_CERO = '0x' + '0'.repeat(64);

/** Dirección cero (address(0)). */
export const DIRECCION_CERO = '0x' + '0'.repeat(40);

/**
 * Formato de un bytes32 (hash SHA-256 de metadatos o evidencia):
 * "0x" seguido de exactamente 64 caracteres hexadecimales.
 * La interfaz lo normaliza a minúsculas.
 */
export const FORMATO_HASH = /^0x[0-9a-fA-F]{64}$/;

/** Formato de una dirección: "0x" + 40 hexadecimales. */
export const FORMATO_DIRECCION = /^0x[0-9a-fA-F]{40}$/;

/**
 * enum Categoria, en el MISMO ORDEN que en Solidity (el índice es el valor uint8).
 * @type {readonly ['Empresarial', 'Universitario', 'Independiente', 'Social']}
 */
export const CATEGORIAS = Object.freeze(/** @type {const} */ (['Empresarial', 'Universitario', 'Independiente', 'Social']));

/**
 * enum EstadoProyecto, en el MISMO ORDEN que en Solidity.
 * @type {readonly ['EsperandoVerificador', 'Financiando', 'EnEjecucion', 'Completado', 'Anulado', 'Fallido', 'Cancelado']}
 */
export const ESTADOS_PROYECTO = Object.freeze(/** @type {const} */ ([
  'EsperandoVerificador',
  'Financiando',
  'EnEjecucion',
  'Completado',
  'Anulado',
  'Fallido',
  'Cancelado',
]));

/**
 * enum EstadoHito, en el MISMO ORDEN que en Solidity.
 * @type {readonly ['Pendiente', 'EnRevision', 'Aprobado', 'Rechazado']}
 */
export const ESTADOS_HITO = Object.freeze(/** @type {const} */ (['Pendiente', 'EnRevision', 'Aprobado', 'Rechazado']));

/** Textos para mostrar en pantalla. */
export const ETIQUETAS_CATEGORIA = Object.freeze({
  Empresarial: 'Innovación empresarial',
  Universitario: 'Universitario',
  Independiente: 'Independiente',
  Social: 'Social',
});

export const ETIQUETAS_ESTADO_PROYECTO = Object.freeze({
  EsperandoVerificador: 'Esperando verificador',
  Financiando: 'En financiación',
  EnEjecucion: 'En ejecución',
  Completado: 'Completado',
  Anulado: 'Anulado',
  Fallido: 'Financiación fallida',
  Cancelado: 'Cancelado',
});

export const ETIQUETAS_ESTADO_HITO = Object.freeze({
  Pendiente: 'Pendiente',
  EnRevision: 'En revisión',
  Aprobado: 'Aprobado',
  Rechazado: 'Rechazado',
});

/**
 * Eventos de los contratos con sus parámetros, en el orden de Solidity.
 * `idProyecto` de un evento = su parámetro `id` (todos los de HitoFund lo indexan).
 */
export const EVENTOS = Object.freeze({
  HitoFund: Object.freeze({
    ProyectoCreado: ['id', 'ejecutor', 'verificador', 'meta', 'categoria'],
    EncargoAceptado: ['id', 'verificador'],
    EncargoRechazado: ['id', 'verificador'],
    ProyectoAnulado: ['id', 'por'],
    AporteRealizado: ['id', 'aportante', 'monto', 'recaudado'],
    FinanciacionCompletada: ['id', 'recaudado'],
    FinanciacionFallida: ['id', 'recaudado'],
    EvidenciaPresentada: ['id', 'indiceHito', 'enlace', 'hash', 'intento'],
    HitoAprobado: ['id', 'indiceHito', 'monto', 'ejecutor'],
    HitoRechazado: ['id', 'indiceHito', 'motivo'],
    ProyectoCompletado: ['id', 'pagado'],
    ProyectoCancelado: ['id', 'por', 'saldoReembolsable'],
    ReembolsoRetirado: ['id', 'aportante', 'monto'],
  }),
  HitoFundToken: Object.freeze({
    // Se registran solo estos dos; los Transfer del ERC-20 no se guardan en el historial.
    Approval: ['owner', 'spender', 'value'],
    FaucetUsado: ['cuenta', 'monto'],
  }),
});

/**
 * Errores del contrato: código estable → texto EXACTO del `require` (motivo)
 * y mensaje amigable para la pantalla.
 * Si un texto cambia en la versión oficial, basta con cambiarlo aquí.
 */
export const ERRORES_CONTRATO = Object.freeze({
  // Modificadores y lecturas
  PROYECTO_INEXISTENTE: { motivo: 'Proyecto inexistente', mensaje: 'El proyecto no existe.' },
  SOLO_EJECUTOR: { motivo: 'Solo el ejecutor', mensaje: 'Solo el ejecutor del proyecto puede hacer esto.' },
  SOLO_VERIFICADOR: { motivo: 'Solo el verificador designado', mensaje: 'Solo el verificador designado puede hacer esto.' },
  ESTADO_NO_PERMITIDO: { motivo: 'Accion no permitida en el estado actual', mensaje: 'Esta acción no está permitida en el estado actual del proyecto.' },
  HITO_INEXISTENTE: { motivo: 'Hito inexistente', mensaje: 'El hito no existe.' },
  TOKEN_INVALIDO: { motivo: 'Token invalido', mensaje: 'La dirección del token es inválida.' },

  // crearProyecto
  TITULO_VACIO: { motivo: 'Titulo vacio', mensaje: 'El título es obligatorio.' },
  VERIFICADOR_INVALIDO: { motivo: 'Verificador invalido', mensaje: 'La dirección del verificador es inválida.' },
  VERIFICADOR_ES_EJECUTOR: { motivo: 'El verificador no puede ser el ejecutor', mensaje: 'El verificador no puede ser la misma cuenta que el ejecutor.' },
  ACEPTACION_NO_FUTURA: { motivo: 'La aceptacion debe vencer en el futuro', mensaje: 'La fecha límite de aceptación debe estar en el futuro.' },
  FINANCIACION_ANTES_DE_ACEPTACION: { motivo: 'Financiacion debe vencer despues de la aceptacion', mensaje: 'La financiación debe vencer después de la aceptación.' },
  PLAZO_REVISION_INVALIDO: { motivo: 'Plazo de revision invalido', mensaje: 'El plazo de revisión debe ser mayor que cero.' },
  METADATOS_URI_VACIO: { motivo: 'Enlace de metadatos vacio', mensaje: 'El enlace de metadatos es obligatorio.' },
  METADATOS_HASH_VACIO: { motivo: 'Hash de metadatos vacio', mensaje: 'El hash de metadatos es obligatorio.' },
  CANTIDAD_HITOS_INVALIDA: { motivo: 'Debe tener entre 1 y 10 hitos', mensaje: 'El proyecto debe tener entre 1 y 10 hitos.' },
  LISTAS_HITOS_DISTINTAS: { motivo: 'Listas de hitos de distinto tamanio', mensaje: 'Las listas de hitos no tienen el mismo tamaño.' },
  MONTO_HITO_NO_POSITIVO: { motivo: 'Monto de hito debe ser positivo', mensaje: 'Cada hito debe tener un monto mayor que cero.' },
  ENTREGABLE_VACIO: { motivo: 'Entregable vacio', mensaje: 'Cada hito debe tener un entregable.' },
  FECHAS_HITOS_DESORDENADAS: { motivo: 'Fechas de hitos fuera de orden', mensaje: 'Las fechas de los hitos deben ser posteriores a la financiación y crecientes.' },
  SUMA_HITOS_DISTINTA_META: { motivo: 'La suma de los hitos debe ser igual a la meta', mensaje: 'La suma de los montos de los hitos debe ser igual a la meta.' },

  // Aceptación
  PLAZO_ACEPTACION_VENCIDO: { motivo: 'Plazo de aceptacion vencido', mensaje: 'Venció el plazo para aceptar el encargo.' },
  PLAZO_ACEPTACION_VIGENTE: { motivo: 'El plazo de aceptacion sigue vigente', mensaje: 'El plazo de aceptación todavía no vence.' },

  // Financiación
  PLAZO_FINANCIACION_VENCIDO: { motivo: 'Plazo de financiacion vencido', mensaje: 'Venció el plazo de financiación.' },
  EJECUTOR_O_VERIFICADOR_NO_APORTAN: { motivo: 'El ejecutor y el verificador no pueden aportar', mensaje: 'El ejecutor y el verificador no pueden aportar a su propio proyecto.' },
  MONTO_NO_POSITIVO: { motivo: 'El monto debe ser positivo', mensaje: 'El monto debe ser mayor que cero.' },
  APORTE_SUPERA_META: { motivo: 'El aporte supera lo que falta para la meta', mensaje: 'El aporte supera lo que falta para completar la meta.' },
  SALDO_INSUFICIENTE: { motivo: 'Saldo de token insuficiente', mensaje: 'No tienes suficientes htPEN.' },
  ALLOWANCE_INSUFICIENTE: { motivo: 'Primero aprueba (approve) el monto', mensaje: 'Primero autoriza a HitoFund a usar ese monto de htPEN.' },
  FINANCIACION_VIGENTE: { motivo: 'La financiacion sigue vigente', mensaje: 'La financiación todavía no vence.' },

  // Evidencias y revisión
  HITO_NO_ACTUAL: { motivo: 'Solo se puede presentar el hito actual', mensaje: 'Solo se puede presentar evidencia del hito actual.' },
  HITO_YA_EN_REVISION_O_APROBADO: { motivo: 'El hito ya esta en revision o aprobado', mensaje: 'El hito ya está en revisión o aprobado.' },
  PLAZO_HITO_VENCIDO: { motivo: 'Plazo del hito vencido', mensaje: 'Venció el plazo para presentar este hito.' },
  EVIDENCIA_URI_VACIA: { motivo: 'Enlace de evidencia vacio', mensaje: 'El enlace de la evidencia es obligatorio.' },
  EVIDENCIA_HASH_VACIO: { motivo: 'Hash de evidencia vacio', mensaje: 'El hash de la evidencia es obligatorio.' },
  HITO_NO_EN_REVISION: { motivo: 'El hito actual no esta en revision', mensaje: 'El hito actual no está en revisión.' },
  PLAZO_REVISION_VENCIDO: { motivo: 'Plazo de revision vencido', mensaje: 'Venció el plazo de revisión de este hito.' },
  MOTIVO_OBLIGATORIO: { motivo: 'El motivo es obligatorio', mensaje: 'Debes escribir el motivo del rechazo.' },

  // Cancelación
  SOLO_EJECUTOR_EN_FINANCIACION: { motivo: 'Solo el ejecutor puede cancelar durante la financiacion', mensaje: 'Durante la financiación solo el ejecutor puede cancelar.' },
  REVISION_VIGENTE: { motivo: 'Revision vigente: no se puede cancelar', mensaje: 'No se puede cancelar mientras una revisión está vigente.' },
  SIN_PERMISO_CANCELAR: { motivo: 'Sin permiso para cancelar', mensaje: 'No tienes permiso para cancelar este proyecto.' },
  SIN_CAUSAL_CANCELACION: { motivo: 'No hay causal de cancelacion', mensaje: 'Todavía no venció ningún plazo que permita cancelar.' },
  NO_CANCELABLE: { motivo: 'El proyecto no se puede cancelar en este estado', mensaje: 'El proyecto no se puede cancelar en su estado actual.' },

  // Reembolsos
  SIN_REEMBOLSOS: { motivo: 'No hay reembolsos en este estado', mensaje: 'Este proyecto no tiene reembolsos disponibles.' },
  NO_APORTASTE: { motivo: 'No aportaste a este proyecto', mensaje: 'No aportaste a este proyecto.' },
  YA_REEMBOLSADO: { motivo: 'Ya retiraste tu reembolso', mensaje: 'Ya retiraste tu reembolso.' },

  // HitoFundToken
  FAUCET_EN_ESPERA: { motivo: 'Espera 24 horas entre usos del faucet', mensaje: 'Debes esperar 24 horas entre usos del faucet.' },
});

/** @typedef {keyof typeof ERRORES_CONTRATO} CodigoErrorContrato */

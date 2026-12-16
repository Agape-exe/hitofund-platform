/**
 * Constantes y enumeraciones compartidas de HitoFund.
 * Corresponden 1:1 con `HitoFundTypes.sol` (Módulo 01).
 */

export const CATEGORIAS = {
    Empresarial: 0,
    Universitario: 1,
    Independiente: 2,
    Social: 3
};

export const ETIQUETAS_CATEGORIA = {
    [CATEGORIAS.Empresarial]: "Innovación empresarial",
    [CATEGORIAS.Universitario]: "Universitario",
    [CATEGORIAS.Independiente]: "Independiente",
    [CATEGORIAS.Social]: "Social"
};

export const ESTADOS_PROYECTO = {
    EsperandoVerificador: 0,
    Financiando: 1,
    EnEjecucion: 2,
    Completado: 3,
    Anulado: 4,
    Fallido: 5,
    Cancelado: 6
};

export const ETIQUETAS_ESTADO_PROYECTO = {
    [ESTADOS_PROYECTO.EsperandoVerificador]: "Esperando verificador",
    [ESTADOS_PROYECTO.Financiando]: "Financiando",
    [ESTADOS_PROYECTO.EnEjecucion]: "En ejecución",
    [ESTADOS_PROYECTO.Completado]: "Completado",
    [ESTADOS_PROYECTO.Anulado]: "Anulado",
    [ESTADOS_PROYECTO.Fallido]: "Fallido",
    [ESTADOS_PROYECTO.Cancelado]: "Cancelado"
};

export const CLASES_ESTADO_PROYECTO = {
    [ESTADOS_PROYECTO.EsperandoVerificador]: "status-waiting",
    [ESTADOS_PROYECTO.Financiando]: "status-funding",
    [ESTADOS_PROYECTO.EnEjecucion]: "status-active",
    [ESTADOS_PROYECTO.Completado]: "status-completed",
    [ESTADOS_PROYECTO.Anulado]: "status-void",
    [ESTADOS_PROYECTO.Fallido]: "status-failed",
    [ESTADOS_PROYECTO.Cancelado]: "status-cancelled"
};

export const ESTADOS_HITO = {
    Pendiente: 0,
    EnRevision: 1,
    Aprobado: 2,
    Rechazado: 3
};

export const ETIQUETAS_ESTADO_HITO = {
    [ESTADOS_HITO.Pendiente]: "Pendiente",
    [ESTADOS_HITO.EnRevision]: "En revisión",
    [ESTADOS_HITO.Aprobado]: "Aprobado",
    [ESTADOS_HITO.Rechazado]: "Rechazado"
};

export const CLASES_ESTADO_HITO = {
    [ESTADOS_HITO.Pendiente]: "milestone-pending",
    [ESTADOS_HITO.EnRevision]: "milestone-review",
    [ESTADOS_HITO.Aprobado]: "milestone-approved",
    [ESTADOS_HITO.Rechazado]: "milestone-rejected"
};

export const CUENTAS_PRUEBA_MOCK = [
    {
        rol: "Ejecutor A (Principal)",
        nombre: "Equipo Innovación Demo",
        direccion: "0x1111111111111111111111111111111111111111",
        saldoUnidades: "12500000000" // 12,500 htPEN
    },
    {
        rol: "Ejecutor B (Alterno)",
        nombre: "Laboratorio Robótica Demo",
        direccion: "0x2222222222222222222222222222222222222222",
        saldoUnidades: "4800000000" // 4,800 htPEN
    },
    {
        rol: "Verificador Designado",
        nombre: "Auditoría Técnica Demo",
        direccion: "0x3333333333333333333333333333333333333333",
        saldoUnidades: "1000000000" // 1,000 htPEN
    },
    {
        rol: "Financiador Demo",
        nombre: "Patrocinador Institucional",
        direccion: "0x4444444444444444444444444444444444444444",
        saldoUnidades: "25000000000" // 25,000 htPEN
    }
];

export const ETHERSCAN_SEPOLIA_BASE = "https://sepolia.etherscan.io";

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Tipos compartidos de HitoFund (Estudiante 1 · Módulo 01).
// Son la "base común": el adaptador JS (Estudiante 2) traduce estos números a texto.

// Categorías del catálogo. Las cuatro usan la misma lógica.
enum Categoria {
    Empresarial,    // 0 · innovación empresarial
    Universitario,  // 1
    Independiente,  // 2
    Social          // 3
}

// Estados del proyecto.
// Camino feliz: EsperandoVerificador -> Financiando -> EnEjecucion -> Completado
// Alternativos: Anulado (sin fondos), Fallido (meta no alcanzada), Cancelado (saldo no pagado)
enum EstadoProyecto {
    EsperandoVerificador, // 0
    Financiando,          // 1
    EnEjecucion,          // 2
    Completado,           // 3
    Anulado,              // 4
    Fallido,              // 5
    Cancelado             // 6
}

// Estados de cada hito. Un hito Rechazado se puede volver a presentar.
enum EstadoHito {
    Pendiente,  // 0
    EnRevision, // 1
    Aprobado,   // 2
    Rechazado   // 3
}

struct Proyecto {
    uint256 id;
    address ejecutor;
    address verificador;
    string titulo;
    Categoria categoria;
    uint256 meta;                     // unidades mínimas del token (6 decimales)
    uint256 recaudado;                // total aportado
    uint256 pagado;                   // total liberado al ejecutor
    uint256 fechaLimiteAceptacion;    // hasta cuándo el verificador puede aceptar
    uint256 fechaLimiteFinanciacion;  // hasta cuándo se puede aportar
    uint256 plazoRevision;            // segundos que tiene el verificador para decidir
    string metadatosURI;              // enlace de Drive al JSON de descripción y criterios
    bytes32 metadatosHash;            // SHA-256 de ese JSON
    EstadoProyecto estado;
    uint256 hitoActual;               // índice (desde 0) del hito que toca resolver
    uint256 cantidadHitos;
    uint256 saldoReembolsable;        // se congela al cancelar o fallar
    uint256 totalReembolsado;
    uint256 creadoEn;
}

// Datos de entrada de crearProyecto() (los hitos van en listas aparte).
// En Remix se escribe como tupla, en este orden:
// ["titulo", categoria, "0xVerificador", meta, fechaLimiteAceptacion, fechaLimiteFinanciacion, plazoRevision, "enlace", "0xhash"]
struct DatosProyecto {
    string titulo;
    Categoria categoria;
    address verificador;
    uint256 meta;                    // unidades mínimas; = suma de los hitos
    uint256 fechaLimiteAceptacion;   // unix (segundos)
    uint256 fechaLimiteFinanciacion; // unix (segundos)
    uint256 plazoRevision;           // segundos
    string metadatosURI;
    bytes32 metadatosHash;
}

struct Hito {
    string entregable;     // descripción corta; el criterio completo va en los metadatos
    uint256 monto;
    uint256 fechaLimite;   // hasta cuándo el ejecutor puede presentar evidencia
    EstadoHito estado;
    string evidenciaURI;   // enlace de Drive
    bytes32 evidenciaHash; // SHA-256 del archivo
    uint256 fechaEnvio;    // cuándo se presentó la última evidencia
    string motivoRechazo;  // último motivo de rechazo
    uint256 intentos;      // cuántas veces se presentó evidencia
}

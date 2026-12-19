// @ts-check
/**
 * HitoFund · interfaz común (contrato JavaScript entre pantallas y adaptadores).
 *
 * Las pantallas importan SIEMPRE `api` desde frontend/shared/api/index.js y usan solo
 * lo documentado aquí. El adaptador mock (frontend/shared/mocks/) y el adaptador
 * blockchain (frontend/shared/blockchain/) implementan exactamente estas funciones.
 *
 * Convenciones
 * - Todas las funciones devuelven una Promise, salvo `escuchar` (síncrona).
 * - Montos de token y ETH: bigint en unidades mínimas (htPEN: 6 decimales; ETH: 18).
 *   Pasar un number o un string como monto lanza FORMATO_INVALIDO.
 * - Fechas: number en segundos unix. Plazos: number en segundos. Ids e índices: number.
 * - Direcciones: string en minúsculas. Hashes bytes32: "0x" + 64 hexadecimales en minúsculas.
 * - Enums: el nombre del enum de Solidity ('Financiando', 'EnRevision', ...).
 *   Para mostrarlos usa ETIQUETAS_* de contrato.js.
 * - `direccion?` opcional: si se omite, se usa la cuenta conectada.
 * - Errores: siempre HitoFundError (ver errores.js). Decide por `error.codigo`.
 *
 * @module shared/api/interfaz
 */

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

/** @typedef {'Empresarial' | 'Universitario' | 'Independiente' | 'Social'} Categoria */
/** @typedef {'EsperandoVerificador' | 'Financiando' | 'EnEjecucion' | 'Completado' | 'Anulado' | 'Fallido' | 'Cancelado'} EstadoProyecto */
/** @typedef {'Pendiente' | 'EnRevision' | 'Aprobado' | 'Rechazado'} EstadoHito */
/** @typedef {'ejecutor' | 'verificador' | 'aportante' | 'visitante'} Rol */

/**
 * Copia fiel del struct Proyecto de HitoFundTypes.sol.
 * @typedef {object} Proyecto
 * @property {number} id
 * @property {string} ejecutor
 * @property {string} verificador
 * @property {string} titulo
 * @property {Categoria} categoria
 * @property {bigint} meta                     Unidades mínimas; = suma de los hitos.
 * @property {bigint} recaudado                Total aportado.
 * @property {bigint} pagado                   Total liberado al ejecutor.
 * @property {number} fechaLimiteAceptacion    Hasta cuándo el verificador puede aceptar (inclusive).
 * @property {number} fechaLimiteFinanciacion  Hasta cuándo se puede aportar (inclusive).
 * @property {number} plazoRevision            Segundos que tiene el verificador para decidir.
 * @property {string} metadatosURI             Enlace al JSON de descripción y criterios.
 * @property {string} metadatosHash            SHA-256 de ese JSON (bytes32).
 * @property {EstadoProyecto} estado
 * @property {number} hitoActual               Índice (desde 0) del hito que toca resolver.
 * @property {number} cantidadHitos
 * @property {bigint} saldoReembolsable        Se congela al cancelar o fallar.
 * @property {bigint} totalReembolsado
 * @property {number} creadoEn
 */

/**
 * Copia fiel del struct Hito, más `indice` (calculado por la interfaz).
 * Mientras no hay evidencia: evidenciaURI = '', evidenciaHash = HASH_CERO, fechaEnvio = 0.
 * @typedef {object} Hito
 * @property {number} indice
 * @property {string} entregable
 * @property {bigint} monto
 * @property {number} fechaLimite     Hasta cuándo el ejecutor puede presentar evidencia (inclusive).
 * @property {EstadoHito} estado
 * @property {string} evidenciaURI
 * @property {string} evidenciaHash   SHA-256 del archivo (bytes32).
 * @property {number} fechaEnvio      Cuándo se presentó la última evidencia.
 * @property {string} motivoRechazo   Último motivo de rechazo.
 * @property {number} intentos        Cuántas veces se presentó evidencia.
 */

/**
 * Datos de entrada de crearProyecto (struct DatosProyecto, sin los hitos).
 * @typedef {object} DatosProyecto
 * @property {string} titulo
 * @property {Categoria} categoria
 * @property {string} verificador
 * @property {bigint} meta
 * @property {number} fechaLimiteAceptacion
 * @property {number} fechaLimiteFinanciacion
 * @property {number} plazoRevision
 * @property {string} metadatosURI
 * @property {string} metadatosHash
 */

/**
 * Un hito al crear el proyecto. La interfaz lo separa en las 3 listas del contrato.
 * @typedef {object} HitoNuevo
 * @property {string} entregable
 * @property {bigint} monto
 * @property {number} fechaLimite
 */

/**
 * Un evento emitido por los contratos.
 * @typedef {object} Evento
 * @property {'HitoFund' | 'HitoFundToken'} contrato
 * @property {string} nombre          Nombre del evento en Solidity (ver EVENTOS en contrato.js).
 * @property {number|null} idProyecto Su parámetro `id`, o null en eventos del token.
 * @property {Record<string, any>} datos Parámetros con su nombre de Solidity.
 * @property {number} bloque
 * @property {number} timestamp
 * @property {string} hashTx
 */

/**
 * Resultado de una transacción confirmada.
 * @typedef {object} ResultadoTx
 * @property {string} hash        En el mock: 'mock-tx-000001' (no es un hash real).
 * @property {boolean} simulado   true en el mock.
 * @property {number} bloque
 * @property {number} timestamp
 * @property {Evento[]} eventos
 * @property {string|null} enlaceExplorador Enlace a Etherscan; null en el mock.
 */

/**
 * Opciones de toda función que envía una transacción.
 * @typedef {object} OpcionesTx
 * @property {(hash: string) => void} [alEnviar] Se llama cuando la transacción se envió
 *   y aún no se confirma (para mostrar "pendiente").
 */

/**
 * @typedef {object} InfoRed
 * @property {number} chainId
 * @property {string} nombre
 * @property {boolean} esCorrecta  true si es Sepolia.
 */

/**
 * @typedef {object} EstadoFaucet
 * @property {boolean} puedeUsar
 * @property {number} proximo   Momento unix desde el que puede volver a usarlo (0 si nunca lo usó).
 * @property {bigint} cantidad  Lo que entrega cada uso (5,000 htPEN).
 */

/**
 * @typedef {object} Aporte
 * @property {string} direccion
 * @property {bigint} monto
 * @property {boolean} reembolsado
 */

/**
 * @typedef {object} MisProyectos
 * @property {Proyecto[]} comoEjecutor
 * @property {Proyecto[]} comoVerificador
 * @property {Proyecto[]} comoAportante
 */

/**
 * @typedef {object} CuentaSimulada
 * @property {string} direccion
 * @property {string} nombre
 * @property {boolean} activa  La seleccionada en la billetera simulada (aunque no esté conectada).
 */

/**
 * Herramientas exclusivas del modo simulación. En modo blockchain `api.simulacion` es null.
 * @typedef {object} HerramientasSimulacion
 * @property {() => Promise<CuentaSimulada[]>} listarCuentas
 * @property {(direccion: string) => Promise<void>} cambiarCuenta  Como cambiar de cuenta en MetaMask.
 * @property {(segundos: number) => Promise<number>} adelantarTiempo  Devuelve la nueva hora simulada.
 * @property {() => Promise<void>} reiniciar  Borra todo y vuelve a los datos de ejemplo.
 * @property {(chainId: number) => Promise<void>} simularRed  Para probar la pantalla de red incorrecta.
 * @property {() => void} rechazarSiguienteFirma  La próxima transacción falla con FIRMA_RECHAZADA.
 */

/**
 * La interfaz común.
 * @typedef {object} HitoFundApi
 * @property {'mock' | 'blockchain'} modo
 * @property {HerramientasSimulacion | null} simulacion
 *
 * — Billetera y red —
 * @property {() => Promise<string>} conectar  Pide acceso a la billetera; devuelve la dirección.
 * @property {() => Promise<void>} desconectar  Olvida la cuenta localmente (MetaMask no permite desconectar por código).
 * @property {() => Promise<string|null>} obtenerCuenta  Cuenta conectada o null.
 * @property {() => Promise<InfoRed>} obtenerRed
 * @property {() => Promise<void>} cambiarRed  Pide a la billetera cambiar a Sepolia.
 * @property {() => Promise<number>} obtenerTiempo  Hora de la cadena (segundos). Úsala para comparar plazos.
 *   Lanza RED_INCORRECTA fuera de Sepolia.
 * @property {(tipo: 'cuenta'|'red'|'datos', fn: (valor?: any) => void) => () => void} escuchar
 *   Suscribe a cambios de cuenta, de red o de datos (nueva transacción). Devuelve la función para dejar de escuchar.
 *
 * — Token htPEN —
 * @property {(direccion?: string) => Promise<bigint>} obtenerSaldoEth   wei. Lanza RED_INCORRECTA fuera de Sepolia.
 * @property {(direccion?: string) => Promise<bigint>} obtenerSaldoToken
 * @property {(direccion?: string) => Promise<bigint>} obtenerAllowance  Cuánto puede mover HitoFund de esa cuenta.
 * @property {(monto: bigint, opciones?: OpcionesTx) => Promise<ResultadoTx>} autorizarTokens  approve(HitoFund, monto). Fija el valor, no lo suma.
 * @property {(opciones?: OpcionesTx) => Promise<ResultadoTx>} solicitarFaucet  5,000 htPEN cada 24 h.
 * @property {(direccion?: string) => Promise<EstadoFaucet>} estadoFaucet
 *
 * — Lecturas de HitoFund —
 * @property {(filtro?: {estado?: EstadoProyecto, categoria?: Categoria}) => Promise<Proyecto[]>} listarProyectos
 * @property {(direccion?: string) => Promise<MisProyectos>} misProyectos
 * @property {(id: number) => Promise<Proyecto>} obtenerProyecto
 * @property {(id: number) => Promise<Hito[]>} obtenerHitos
 * @property {(id: number, direccion?: string) => Promise<Rol>} obtenerRol  'visitante' si no hay cuenta conectada.
 * @property {(id: number) => Promise<Aporte[]>} obtenerAportes
 * @property {(id: number, direccion?: string) => Promise<bigint>} reembolsoDisponible  0 si no corresponde.
 * @property {(id: number) => Promise<boolean>} hayVencimiento  true si el hito actual o su revisión vencieron.
 * @property {(filtro?: {idProyecto?: number, cuenta?: string}) => Promise<Evento[]>} obtenerHistorial
 *   Eventos en orden cronológico. `cuenta` filtra los eventos donde aparece esa dirección.
 *
 * — Escrituras de HitoFund (todas aceptan OpcionesTx como último parámetro) —
 * @property {(datos: DatosProyecto, hitos: HitoNuevo[], opciones?: OpcionesTx) => Promise<ResultadoTx & {id: number}>} crearProyecto
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} aceptarVerificador
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} rechazarEncargo
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} resolverAceptacionVencida
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} resolverFinanciacionVencida
 * @property {(id: number, monto: bigint, opciones?: OpcionesTx) => Promise<ResultadoTx>} depositar  Requiere allowance previo.
 * @property {(id: number, indiceHito: number, enlace: string, hash: string, opciones?: OpcionesTx) => Promise<ResultadoTx>} presentarEvidencia
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} aprobarHito  Actúa sobre el hito actual.
 * @property {(id: number, motivo: string, opciones?: OpcionesTx) => Promise<ResultadoTx>} rechazarHito  Actúa sobre el hito actual.
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx>} cancelar
 * @property {(id: number, opciones?: OpcionesTx) => Promise<ResultadoTx & {monto: bigint}>} retirarReembolso
 */

/**
 * Nombres de todas las funciones de la interfaz, con la función o evento Solidity que las respalda.
 * Sirve como documentación y para verificar que un adaptador está completo.
 */
export const METODOS_API = Object.freeze({
  // Billetera y red (sin contrato)
  conectar: 'eth_requestAccounts',
  desconectar: '(local)',
  obtenerCuenta: 'eth_accounts',
  obtenerRed: 'eth_chainId',
  cambiarRed: 'wallet_switchEthereumChain',
  obtenerTiempo: 'timestamp del último bloque',
  escuchar: 'accountsChanged / chainChanged / eventos',
  // Token
  obtenerSaldoEth: 'eth_getBalance',
  obtenerSaldoToken: 'HitoFundToken.balanceOf',
  obtenerAllowance: 'HitoFundToken.allowance(cuenta, HitoFund)',
  autorizarTokens: 'HitoFundToken.approve(HitoFund, monto) → Approval',
  solicitarFaucet: 'HitoFundToken.faucet() → FaucetUsado',
  estadoFaucet: 'HitoFundToken.puedeUsarFaucet / proximoFaucet / CANTIDAD_FAUCET',
  // Lecturas
  listarProyectos: 'HitoFund.totalProyectos + obtenerProyecto(1..n)',
  misProyectos: 'derivado: ejecutor, verificador, aportes(id, cuenta)',
  obtenerProyecto: 'HitoFund.obtenerProyecto',
  obtenerHitos: 'HitoFund.obtenerHitos',
  obtenerRol: 'derivado: ejecutor, verificador, aportes(id, cuenta)',
  obtenerAportes: 'HitoFund.obtenerAportantes + aportes + reembolsado',
  reembolsoDisponible: 'HitoFund.reembolsoDisponible',
  hayVencimiento: 'HitoFund.hayVencimiento',
  obtenerHistorial: 'eventos de HitoFund (+ Approval y FaucetUsado del token)',
  // Escrituras
  crearProyecto: 'HitoFund.crearProyecto → ProyectoCreado',
  aceptarVerificador: 'HitoFund.aceptarVerificador → EncargoAceptado',
  rechazarEncargo: 'HitoFund.rechazarEncargo → EncargoRechazado + ProyectoAnulado',
  resolverAceptacionVencida: 'HitoFund.resolverAceptacionVencida → ProyectoAnulado',
  resolverFinanciacionVencida: 'HitoFund.resolverFinanciacionVencida → FinanciacionFallida',
  depositar: 'HitoFund.depositar → AporteRealizado (+ FinanciacionCompletada)',
  presentarEvidencia: 'HitoFund.presentarEvidencia → EvidenciaPresentada',
  aprobarHito: 'HitoFund.aprobarHito → HitoAprobado (+ ProyectoCompletado)',
  rechazarHito: 'HitoFund.rechazarHito → HitoRechazado',
  cancelar: 'HitoFund.cancelar → ProyectoCancelado o ProyectoAnulado',
  retirarReembolso: 'HitoFund.retirarReembolso → ReembolsoRetirado',
});

/** Funciones de `api.simulacion`. */
export const METODOS_SIMULACION = Object.freeze([
  'listarCuentas',
  'cambiarCuenta',
  'adelantarTiempo',
  'reiniciar',
  'simularRed',
  'rechazarSiguienteFirma',
]);

/**
 * Verifica que un adaptador implementa toda la interfaz. Lanza un Error si falta algo.
 * @param {any} adaptador
 * @returns {HitoFundApi}
 */
export function verificarAdaptador(adaptador) {
  const faltan = Object.keys(METODOS_API).filter((m) => typeof adaptador?.[m] !== 'function');
  if (adaptador?.modo !== 'mock' && adaptador?.modo !== 'blockchain') faltan.push('modo');
  if (adaptador?.simulacion) {
    for (const m of METODOS_SIMULACION) {
      if (typeof adaptador.simulacion[m] !== 'function') faltan.push(`simulacion.${m}`);
    }
  } else if (adaptador?.simulacion !== null) {
    faltan.push('simulacion');
  }
  if (faltan.length) throw new Error(`El adaptador no implementa: ${faltan.join(', ')}`);
  return adaptador;
}

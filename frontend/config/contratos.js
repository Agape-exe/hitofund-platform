// @ts-check
/**
 * HitoFund · configuración centralizada de contratos y red Sepolia.
 *
 * IMPORTANTE:
 * No inventar direcciones. Mientras `hitoFund` o `token` estén vacíos (''),
 * las operaciones de contrato en modo 'blockchain' indicarán que falta el
 * despliegue oficial en Sepolia (Módulo 02).
 *
 * @module config/contratos
 */

import { RED_ESPERADA } from '../shared/api/contrato.js';

export const CONTRATOS_SEPOLIA = Object.freeze({
  /** Dirección del contrato HitoFund desplegado en Sepolia. */
  hitoFund: '0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572',
  /** Dirección del token HitoFundToken (htPEN) desplegado en Sepolia. */
  token: '0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f',
  /** Bloque de despliegue del token, punto de partida del historial de ambos contratos. */
  bloqueDespliegue: 12369819,
  /** Máximo de bloques por consulta eth_getLogs / queryFilter en RPC públicos. */
  maxRangoBloques: 10000,
  /** Concurrencia máxima de llamadas RPC paralelas en lecturas por lotes. */
  concurrenciaRpc: 5,
  /** RPC público de solo lectura para Sepolia (sin necesidad de MetaMask). */
  rpcLectura: 'https://ethereum-sepolia-rpc.publicnode.com',
});

/** Parámetros EIP-3085 para agregar Sepolia en MetaMask ante error 4902. */
export const SEPOLIA_CHAIN_PARAMS = Object.freeze({
  chainId: RED_ESPERADA.chainIdHex,
  chainName: 'Ethereum Sepolia',
  nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: [CONTRATOS_SEPOLIA.rpcLectura],
  blockExplorerUrls: ['https://sepolia.etherscan.io'],
});

/** ABI mínimo de HitoFund.sol (Módulo 01) compatible con ethers.js v6. */
export const ABI_HITOFUND = Object.freeze([
  'function token() view returns (address)',
  'function totalProyectos() view returns (uint256)',
  'function obtenerProyecto(uint256 id) view returns (tuple(uint256 id, address ejecutor, address verificador, string titulo, uint8 categoria, uint256 meta, uint256 recaudado, uint256 pagado, uint256 fechaLimiteAceptacion, uint256 fechaLimiteFinanciacion, uint256 plazoRevision, string metadatosURI, bytes32 metadatosHash, uint8 estado, uint256 hitoActual, uint256 cantidadHitos, uint256 saldoReembolsable, uint256 totalReembolsado, uint256 creadoEn))',
  'function obtenerHitos(uint256 id) view returns (tuple(string entregable, uint256 monto, uint256 fechaLimite, uint8 estado, string evidenciaURI, bytes32 evidenciaHash, uint256 fechaEnvio, string motivoRechazo, uint256 intentos)[])',
  'function obtenerAportantes(uint256 id) view returns (address[])',
  'function aportes(uint256 id, address cuenta) view returns (uint256)',
  'function reembolsado(uint256 id, address cuenta) view returns (bool)',
  'function reembolsoDisponible(uint256 id, address cuenta) view returns (uint256)',
  'function hayVencimiento(uint256 id) view returns (bool)',
  'function crearProyecto(tuple(string titulo, uint8 categoria, address verificador, uint256 meta, uint256 fechaLimiteAceptacion, uint256 fechaLimiteFinanciacion, uint256 plazoRevision, string metadatosURI, bytes32 metadatosHash) datos, string[] entregables, uint256[] montos, uint256[] fechasLimite) returns (uint256 id)',
  'function aceptarVerificador(uint256 id)',
  'function rechazarEncargo(uint256 id)',
  'function resolverAceptacionVencida(uint256 id)',
  'function resolverFinanciacionVencida(uint256 id)',
  'function depositar(uint256 id, uint256 monto)',
  'function presentarEvidencia(uint256 id, uint256 indiceHito, string enlace, bytes32 hash)',
  'function aprobarHito(uint256 id)',
  'function rechazarHito(uint256 id, string motivo)',
  'function cancelar(uint256 id)',
  'function retirarReembolso(uint256 id)',
  'event ProyectoCreado(uint256 indexed id, address indexed ejecutor, address indexed verificador, uint256 meta, uint8 categoria)',
  'event EncargoAceptado(uint256 indexed id, address indexed verificador)',
  'event EncargoRechazado(uint256 indexed id, address indexed verificador)',
  'event ProyectoAnulado(uint256 indexed id, address indexed por)',
  'event AporteRealizado(uint256 indexed id, address indexed aportante, uint256 monto, uint256 recaudado)',
  'event FinanciacionCompletada(uint256 indexed id, uint256 recaudado)',
  'event FinanciacionFallida(uint256 indexed id, uint256 recaudado)',
  'event EvidenciaPresentada(uint256 indexed id, uint256 indexed indiceHito, string enlace, bytes32 hash, uint256 intento)',
  'event HitoAprobado(uint256 indexed id, uint256 indexed indiceHito, uint256 monto, address ejecutor)',
  'event HitoRechazado(uint256 indexed id, uint256 indexed indiceHito, string motivo)',
  'event ProyectoCompletado(uint256 indexed id, uint256 pagado)',
  'event ProyectoCancelado(uint256 indexed id, address indexed por, uint256 saldoReembolsable)',
  'event ReembolsoRetirado(uint256 indexed id, address indexed aportante, uint256 monto)',
]);

/** ABI mínimo de HitoFundToken.sol (Módulo 01 / 02) compatible con ethers.js v6. */
export const ABI_TOKEN = Object.freeze([
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 value) returns (bool)',
  'function faucet()',
  'function puedeUsarFaucet(address cuenta) view returns (bool)',
  'function proximoFaucet(address cuenta) view returns (uint256)',
  'function CANTIDAD_FAUCET() view returns (uint256)',
  'event Approval(address indexed owner, address indexed spender, uint256 value)',
  'event FaucetUsado(address indexed cuenta, uint256 monto)',
]);

# Auditoría Técnica Final — Integración Blockchain (`feature/04-blockchain-integration`)

**Rama auditada:** `feature/04-blockchain-integration`  
**Base:** `origin/develop` (`3d006bd`)  
**Fecha:** 2026-12-17  
**Alcance:** `frontend/config/contratos.js`, `frontend/shared/blockchain/adaptador-blockchain.js`, `frontend/shared/navigation/header.js`, contratos Solidity (`HitoFund.sol`, `HitoFundTypes.sol`, `HitoFundToken.sol`), interfaz común (`interfaz.js`) y suites de prueba.

---

## 1. Contratos y ABI (`ABI_HITOFUND`, `ABI_TOKEN`)

- **`ABI_HITOFUND` vs `HitoFund.sol` y `HitoFundTypes.sol`:**
  - Todas las funciones públicas/externas (`totalProyectos`, `obtenerProyecto`, `obtenerHitos`, `obtenerAportantes`, `aportes`, `reembolsado`, `reembolsoDisponible`, `hayVencimiento`, `crearProyecto`, `aceptarVerificador`, `rechazarEncargo`, `resolverAceptacionVencida`, `resolverFinanciacionVencida`, `depositar`, `presentarEvidencia`, `aprobarHito`, `rechazarHito`, `cancelar`, `retirarReembolso`) y los 13 eventos coinciden en nombre, orden de parámetros, tipos (`uint256`, `uint8`, `address`, `bytes32`, `tuple`) y valores de retorno.
  - `mapearProyecto()` y `mapearHito()` en `adaptador-blockchain.js` interpretan exactamente los 19 campos de `Proyecto` y los 9 campos de `Hito`, convirtiendo enums a nombre (`CATEGORIAS`, `ESTADOS_PROYECTO`, `ESTADOS_HITO`), montos a `bigint` y direcciones/hashes a minúsculas.
- **`ABI_TOKEN` vs `HitoFundToken.sol`:**
  - Coincide exactamente con `balanceOf`, `allowance`, `approve`, `faucet`, `puedeUsarFaucet`, `proximoFaucet`, `CANTIDAD_FAUCET` y los eventos `Approval` y `FaucetUsado`.
- **Funciones inexistentes o incompatibles:** Ninguna detectada.

---

## 2. Auditoría de las 30 operaciones de `METODOS_API`

| Grupo | Operaciones | Provider / Signer | Estado |
|---|---|---|---|
| **Billetera y red (7)** | `conectar`, `desconectar`, `obtenerCuenta`, `obtenerRed`, `cambiarRed`, `obtenerSaldoEth`, `obtenerTiempo`, `escuchar` | EIP-1193 + `BrowserProvider` | **Implementado** |
| **Token htPEN (5)** | `obtenerSaldoToken`, `obtenerAllowance`, `autorizarTokens`, `solicitarFaucet`, `estadoFaucet` | `providerLectura()` / `contratoEscritura('token')` | **Implementado en código** (bloqueado sin `CONTRATOS_SEPOLIA.token`) |
| **Lecturas HitoFund (8)** | `obtenerProyecto`, `obtenerHitos`, `listarProyectos`, `misProyectos`, `obtenerRol`, `obtenerAportes`, `reembolsoDisponible`, `hayVencimiento` | `providerLectura()` (`BrowserProvider` o `JsonRpcProvider`) | **Implementado en código** (bloqueado sin `CONTRATOS_SEPOLIA.hitoFund`) |
| **Historial (1)** | `obtenerHistorial` | `providerLectura()` | **Implementado parcialmente** (solo consulta eventos de `HitoFund`; omite `Approval` y `FaucetUsado` de `HitoFundToken`) |
| **Escrituras HitoFund (11)** | `crearProyecto`, `presentarEvidencia`, `cancelar`, `aceptarVerificador`, `rechazarEncargo`, `resolverAceptacionVencida`, `resolverFinanciacionVencida`, `depositar`, `aprobarHito`, `rechazarHito`, `retirarReembolso` | `contratoEscritura('hitoFund')` (`Signer` + `tx.wait()`) | **Implementado en código** (bloqueado sin `CONTRATOS_SEPOLIA.hitoFund`) |

---

## 3. Transacciones, MetaMask y Sepolia

- **Obtención de Signer y envío:** `contratoEscritura()` exige `obtenerProveedor()`, `chainId === 11155111` (`RED_ESPERADA.chainId`), cuenta conectada y llama `provider.getSigner()`.
- **Confirmación sin falsos positivos:** `ejecutarTx()` invoca `opcionesTx.alEnviar(tx.hash)`, espera `const receipt = await tx.wait()`, verifica `receipt.status === 1`, parsea logs con `Interface` y solo entonces emite `notificar('datos', resultado)`.
- **Errores y rechazos:** `traducirError()` captura `4001` / `ACTION_REJECTED` (`FIRMA_RECHAZADA`), `4902` (`SEPOLIA_NO_ANADIDA`), `-32002` y `error.reason` (`errorDesdeMotivo()`).
- **Red Sepolia en `header.js`:** Detecta la red vía `api.obtenerRed()`, muestra advertencia si no es Sepolia y ofrece el botón **"Cambiar a Sepolia"**, gestionando el error `4902` mediante `wallet_addEthereumChain` con `SEPOLIA_CHAIN_PARAMS`.
- **Desconexión y eventos:** `desconectar()` persiste `hitofund:billetera-desconectada`; `escuchar('cuenta' | 'red' | 'datos')` actualiza la cabecera y las vistas ante `accountsChanged` y `chainChanged`.

---

## 4. Seguridad y arquitectura

- **Sin claves privadas ni secretos en el frontend.**
- **Sin duplicación de MetaMask:** reutiliza `billetera.js` y `ethers.js` de `origin/develop`.
- **Sin confianza en estado local:** todas las lecturas y permisos en modo `'blockchain'` provienen de los contratos; `CONTRATOS_SEPOLIA` inicia vacío (`''`) para impedir falsas ejecuciones.
- **Lecturas sin wallet conectada:** `providerLectura()` usa `JsonRpcProvider(CONTRATOS_SEPOLIA.rpcLectura)` si MetaMask no está instalado o está en otra red.
- **Modo Mock intacto:** `MODO = 'mock'` sigue operando sin alteraciones.

---

## 5. Hallazgos clasificados

| ID | Severidad | Archivo y líneas | Descripción verificada |
|---|---|---|---|
| AUD-01 | **ALTO** | `adaptador-blockchain.js` (`obtenerHistorial`, L530–569) | `obtenerHistorial` solo consulta `queryFilter('*', desde, 'latest')` sobre `HitoFund` y **omite** los eventos `Approval` y `FaucetUsado` de `HitoFundToken` especificados en `interfaz.js` (`METODOS_API.obtenerHistorial`). Además, con `bloqueDespliegue = 0`, los RPC públicos de Sepolia pueden rechazar el rango de bloques. |
| AUD-02 | **MEDIO** | `adaptador-blockchain.js` (`misProyectos` L462, `obtenerRol` L481, `crearProyecto` L572) | `misProyectos()` y `obtenerRol()` no envuelven `contract.aportes()` en `traducirError()`; `crearProyecto()` no valida `Array.isArray(hitos)` ni tipos `number` de `id`/`fechas` antes de `BigInt()`, pudiendo lanzar `TypeError`/`SyntaxError` en lugar de `HitoFundError('FORMATO_INVALIDO')`. |
| AUD-03 | **MEDIO** | `adaptador-blockchain.js` (`contratoEscritura`, L187) | `provider.getSigner()` se llama sin pasar `cuenta` (`provider.getSigner(cuenta)`), lo que en cambios rápidos de cuenta podría no fijar la cuenta esperada. |
| AUD-04 | **BAJO** | `create-project.js`, `evidence.js` | Las llamadas a `api.crearProyecto` y `api.presentarEvidencia` no pasan `{ alEnviar }` para mostrar el hash pendiente antes de que `tx.wait()` confirme en Sepolia. |
| AUD-05 | **BAJO** | `adaptador-blockchain.js` (`listarProyectos`, L450) | Itera secuencialmente `1..totalProyectos()`, lo que puede ser lento en Sepolia cuando crezca el número de proyectos. |

---

## 6. Pruebas ejecutadas y cobertura pendiente

- **Ejecución verificada (`node --test`):** **20/20 pruebas aprobadas** (`hash-and-metadata.test.mjs`: 6/6, `executor-flow.test.mjs`: 10/10, `blockchain-adapter.test.mjs`: 4/4).
- **Cobertura faltante en pruebas unitarias:** No están probadas individualmente en `blockchain-adapter.test.mjs` las operaciones de otros roles (`aceptarVerificador`, `rechazarEncargo`, `depositar`, `aprobarHito`, `rechazarHito`, `retirarReembolso`, `cancelar`, `obtenerHistorial`, `misProyectos`, `obtenerRol`, `obtenerAportes`, `reembolsoDisponible`, `hayVencimiento`, `solicitarFaucet`, `autorizarTokens`, `obtenerAllowance`, `estadoFaucet`) ni la recuperación de UI tras cambiar de cuenta/red a mitad de un formulario.
- **Pruebas reales en Ethereum Sepolia:** **NO ejecutadas** (no existen direcciones desplegadas en `frontend/config/contratos.js`).

---

## 7. Dictamen final y resolución de hallazgos

### Resolución de hallazgos (`AUD-01` a `AUD-05`)

| ID | Estado | Corrección aplicada |
|---|---|---|
| `AUD-01` | **RESUELTO** | `obtenerHistorial()` ahora consulta eventos de `HitoFund` (`*`) y de `HitoFundToken` (`Approval`, `FaucetUsado`) por intervalos de bloques (`CONTRATOS_SEPOLIA.maxRangoBloques`, desde `bloqueDespliegue`), deduplica por `hashTx:indiceLog:nombre`, ordena cronológicamente por `(bloque, txIndex, indiceLog)` y propaga errores RPC sin devolver historiales parciales. |
| `AUD-02` | **RESUELTO** | `misProyectos()` y `obtenerRol()` ahora envuelven todas sus llamadas (incluyendo `contract.aportes()`) en `traducirError()`. |
| `AUD-03` | **RESUELTO** | `crearProyecto()` valida `datos`, `Array.isArray(hitos)` (1–10), montos `bigint > 0n` y fechas/plazos enteros antes de invocar el contrato; `contratoEscritura()` solicita explícitamente `provider.getSigner(cuenta)` y verifica coincidencia con la cuenta conectada. |
| `AUD-04` | **RESUELTO** | `create-project.js` y `evidence.js` incorporan `{ alEnviar }` para mostrar el hash pendiente y enlace a Etherscan sin mostrar éxito antes de `tx.wait()`, manteniendo compatibilidad con Mock. |
| `AUD-05` | **RESUELTO** | `listarProyectos()` ejecuta lotes concurrentes controlados (`CONTRATOS_SEPOLIA.concurrenciaRpc`, 5 por defecto) respetando límites de RPC y propagando errores mediante `traducirError()`. |

### Pruebas tras las correcciones
- `node --test tests/evidence/hash-and-metadata.test.mjs tests/executor/executor-flow.test.mjs tests/blockchain/blockchain-adapter.test.mjs`: **24/24 aprobadas** (`pass 24, fail 0`), cubriendo `AUD-01`–`AUD-05` y operaciones de otros roles (`autorizarTokens`, `depositar`, `aceptarVerificador`, `aprobarHito`, `rechazarHito`, `retirarReembolso`).

### Dictamen actualizado
**APROBADO CON OBSERVACIONES** — Los 5 hallazgos de código (`AUD-01` a `AUD-05`) están resueltos y probados con mocks; únicamente permanece pendiente el despliegue de contratos en Ethereum Sepolia (`frontend/config/contratos.js`) para ejecutar la validación en vivo.

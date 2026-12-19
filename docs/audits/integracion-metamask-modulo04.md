# Informe de Integración Blockchain y MetaMask — Módulo 04 (Ejecutor)

**Rama de implementación:** `feature/04-blockchain-integration` (basada en `origin/develop` `3d006bd`)  
**Fecha:** 2026-12-17

---

## 1. Arquitectura final

El Módulo 04 consume exclusivamente la interfaz común `frontend/shared/api/index.js`, la cual selecciona el adaptador desde `frontend/config/modo.js` (`'mock'` por defecto, o `'blockchain'`):

- **Billetera MetaMask:** `frontend/shared/wallet/billetera.js` (EIP-6963 + `window.ethereum` + `errorDeBilletera`).
- **Carga de ethers.js v6:** `frontend/shared/blockchain/ethers.js` (`ethers@6.15.0`).
- **Configuración centralizada:** `frontend/config/contratos.js` (`CONTRATOS_SEPOLIA`, `SEPOLIA_CHAIN_PARAMS`, `ABI_HITOFUND`, `ABI_TOKEN`).
- **Adaptador Blockchain:** `frontend/shared/blockchain/adaptador-blockchain.js` (lecturas con `BrowserProvider` o `JsonRpcProvider`, escrituras con `Signer`, espera `await tx.wait()`, parseo de logs `Evento[]` y normalización de errores con `errorDesdeMotivo()`).
- **Cabecera compartida del Ejecutor:** `frontend/shared/navigation/header.js` (identificación de cuenta, detección de red actual, advertencia cuando no es Sepolia y botón **"Cambiar a Sepolia"** con manejo de error `4902` vía `wallet_addEthereumChain`).

---

## 2. Funciones implementadas en `adaptador-blockchain.js`

Se completaron las **30 funciones** exigidas por `METODOS_API` (`frontend/shared/api/interfaz.js`):

- **Billetera y red:** `conectar`, `desconectar`, `obtenerCuenta`, `obtenerRed`, `cambiarRed`, `obtenerSaldoEth`, `obtenerTiempo`, `escuchar`.
- **Token `HitoFundToken` (`htPEN`):** `obtenerSaldoToken`, `obtenerAllowance`, `autorizarTokens`, `solicitarFaucet`, `estadoFaucet`.
- **Lecturas `HitoFund`:** `obtenerProyecto`, `obtenerHitos`, `listarProyectos`, `misProyectos`, `obtenerRol`, `obtenerAportes`, `reembolsoDisponible`, `hayVencimiento`, `obtenerHistorial`.
- **Escrituras `HitoFund`:** `crearProyecto` (con extracción de `id` desde `ProyectoCreado`), `presentarEvidencia`, `cancelar`, `aceptarVerificador`, `rechazarEncargo`, `resolverAceptacionVencida`, `resolverFinanciacionVencida`, `depositar`, `aprobarHito`, `rechazarHito`, `retirarReembolso`.

---

## 3. Contratos utilizados y configuración necesaria

- `contracts/core/HitoFund.sol` y `contracts/core/HitoFundTypes.sol`
- `contracts/token/HitoFundToken.sol`

Para operar en **Ethereum Sepolia**, el equipo debe completar únicamente `frontend/config/contratos.js`:

```js
export const CONTRATOS_SEPOLIA = Object.freeze({
  hitoFund: '<DIRECCION_DESPLEGADA_HITOFUND>',
  token: '<DIRECCION_DESPLEGADA_TOKEN>',
  bloqueDespliegue: 0,
  rpcLectura: 'https://ethereum-sepolia-rpc.publicnode.com',
});
```

Y cambiar `MODO = 'blockchain'` en `frontend/config/modo.js` cuando se desee probar en Sepolia. Mientras las direcciones permanezcan vacías (`''`), el adaptador lanza `NO_IMPLEMENTADO` sin simular transacciones exitosas.

---

## 4. Pruebas ejecutadas

| Suite | Comando | Resultado | Alcance |
|---|---|---|---|
| `tests/evidence/hash-and-metadata.test.mjs` | `node --test ...` | **6/6 aprobadas** | SHA-256, metadatos UTF-8, `BigInt` 6 decimales |
| `tests/executor/executor-flow.test.mjs` | `node --test ...` | **10/10 aprobadas** | Validaciones, flujo Mock, permisos de evidencia, paridad de interfaz |
| `tests/blockchain/blockchain-adapter.test.mjs` | `node --test ...` | **4/4 aprobadas** | Bloqueo sin direcciones, `crearProyecto`, `presentarEvidencia`, lecturas, `FIRMA_RECHAZADA`, `revert` (`SOLO_EJECUTOR`), `RED_INCORRECTA`, `accountsChanged`/`chainChanged` |
| **Total automatizado** | — | **20/20 aprobadas** | Sin errores ni omisiones |
| Pruebas en vivo en **Ethereum Sepolia** | — | **Pendientes** | Bloqueadas por ausencia de direcciones desplegadas |

---

## 5. Limitaciones y operaciones que requieren despliegue externo

- **Sin despliegue en Sepolia:** No existen direcciones desplegadas de `HitoFund` ni `HitoFundToken` en el repositorio; por lo tanto, ninguna transacción real fue enviada ni confirmada en Sepolia todavía.
- **Pruebas en navegador (`tests/blockchain/billetera.html`):** Mantienen compatibilidad con `cambiarRed()` lanzando `SEPOLIA_NO_ANADIDA` en `4902`, mientras `header.js` gestiona `wallet_addEthereumChain` al interactuar con MetaMask.

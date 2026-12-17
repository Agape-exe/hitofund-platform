# Auditoría Técnica de Ramas e Integración MetaMask — HitoFund (Módulo 04)

**Repositorio:** `Agape-exe/hitofund-platform`  
**Fecha de auditoría:** 2026-12-17  
**Rama local activa durante la inspección:** `feature/04-executor` (`de6283f`, estado previo al refactor en `develop`)  
**Rama de integración inspeccionada:** `origin/develop` (`3d006bd`)

---

## 1. Estado general del repositorio

- Todas las ramas de trabajo visibles en el remoto (`feature/01-contratos`, `feature/02-interfaz-mocks`, `feature/02-metamask`, `feature/04-executor` vía commit `57ca602`, y `refactor/04-usar-interfaz-comun`) **ya fueron fusionadas en `origin/develop`**.
- `origin/main` permanece en la estructura base inicial (`d8097f6`).
- La rama local `feature/04-executor` (`de6283f`) conserva la versión anterior al PR #4 (`refactor/04-usar-interfaz-comun`), mientras que `origin/develop` ya contiene el Módulo 04 refactorizado para usar la interfaz común (`frontend/shared/api/index.js`).

---

## 2. Inventario de ramas

| Rama | Último commit | Diferencia frente a `origin/develop` | Estado |
|---|---|---|---|
| `origin/main` | `d8097f6` | Base inicial sin módulos | Intacta |
| `origin/develop` | `3d006bd` | Referencia principal de integración | Contiene M01, M02 (parcial) y M04 (refactorizado) |
| `origin/feature/01-contratos` | `1df187a` | `0` commits por delante (PR #5 mergeado) | Integrada en `develop` |
| `origin/feature/02-interfaz-mocks` | `d0c7753` | `0` commits por delante (PR #1 mergeado) | Integrada en `develop` |
| `origin/feature/02-metamask` | `f525d6f` | `0` commits por delante (PR #3 mergeado) | Integrada en `develop` |
| `origin/refactor/04-usar-interfaz-comun` | `d0498c1` | `0` commits por delante (PR #4 mergeado) | Integrada en `develop` |
| `origin/feature/04-executor` | `de6283f` | Su contenido base entró en `57ca602` y fue refactorizado en PR #4 | Histórica / local desactualizada respecto a `develop` |

---

## 3. Resumen de funcionalidades por rama

### A. `feature/02-metamask` (PR #3 — `ce11d85`)
- **`frontend/shared/wallet/billetera.js`**:
  - `detectarMetaMask()`: detecta MetaMask mediante EIP-6963 (`rdns === 'io.metamask'`) y fallback en `window.ethereum` (`isMetaMask`).
  - `errorDeBilletera()`: traduce códigos EIP-1193/ethers (`4001` / `ACTION_REJECTED` → `FIRMA_RECHAZADA`, `4902` → `SEPOLIA_NO_ANADIDA`, `-32002` → solicitud pendiente).
- **`frontend/shared/blockchain/ethers.js`**:
  - `cargarEthers()`: importa dinámicamente `ethers@6.15.0` desde jsDelivr CDN.
- **`frontend/shared/blockchain/adaptador-blockchain.js`**:
  - Implementa **únicamente billetera y red**: `conectar()` (`eth_requestAccounts`), `desconectar()` (lógico vía `localStorage`), `obtenerCuenta()` (`eth_accounts`), `obtenerRed()` (`eth_chainId`, valida `11155111` Sepolia), `cambiarRed()` (`wallet_switchEthereumChain` a `0xaa36a7`), `obtenerSaldoEth()`, `obtenerTiempo()` y `escuchar('cuenta' | 'red' | 'datos')` (`accountsChanged`, `chainChanged`).
  - **Todas las demás funciones de `METODOS_API` (contratos y token) lanzan `NO_IMPLEMENTADO`**.
- **`frontend/wallet/index.html` y `wallet.js`**: página de prueba aislada de billetera/red.
- **`tests/blockchain/pruebas-billetera.js`**: pruebas en navegador con proveedor EIP-1193 simulado.

### B. `feature/02-interfaz-mocks` (PR #1 — `04cc90b`)
- Define el contrato de comunicación común en `frontend/shared/api/` (`index.js`, `interfaz.js`, `contrato.js`, `errores.js`, `formato.js`) y `frontend/config/modo.js` (`MODO = 'mock'`).
- Implementa `adaptador-mock.js` + `motor-contrato.js` + `panel-simulacion.js` + fixtures realistas.

### C. `feature/01-contratos` (PR #5 — `3d006bd`)
- Incorpora `contracts/core/HitoFundTypes.sol`, `contracts/core/HitoFund.sol` y `contracts/token/HitoFundToken.sol`.
- Coincide exactamente con los tipos y textos `require` declarados en `frontend/shared/api/contrato.js`.

### D. `refactor/04-usar-interfaz-comun` (PR #4 — `9b383b5`)
- Migra `frontend/executor/*`, `frontend/shared/navigation/header.js`, `frontend/shared/evidence/validation.js` y `tests/executor/executor-flow.test.mjs` a la interfaz común `frontend/shared/api/index.js`.
- Crea `frontend/executor/js/interfaz-ejecutor.js` (estados por nombre, `ahoraCadena()`, `obtenerProyectoConHitos()`, verificación de metadatos por SHA-256 y mapeo de eventos).
- Elimina los archivos propios anteriores del Módulo 04 (`hitofund-api.js`, `constants.js`, `mock-adapter.js`, `real-adapter.js`) para evitar duplicación.

### E. `feature/04-executor` (local `de6283f`)
- Contiene la implementación original previa al PR #4 (incluyendo `deliverables/HitoFund_Modulo04_Ejecutor.zip`), ya superada en `origin/develop` por la versión refactorizada.

---

## 4. Comparación de cambios frente a `develop`

En `origin/develop` **no existe código duplicado** entre MetaMask (M02) y Ejecutor (M04):
- `header.js` en `origin/develop` ya llama a `api.conectar()`, `api.desconectar()`, `api.obtenerCuenta()`, `api.obtenerSaldoToken()` y `api.escuchar('cuenta' | 'red' | 'datos')`.
- Sin embargo, el **adaptador blockchain** (`adaptador-blockchain.js`) todavía no tiene implementados los contratos ni el token, por lo que al cambiar `frontend/config/modo.js` a `'blockchain'`, **ninguna operación de negocio del Módulo 04 funciona**.

---

## 5. Estado de la implementación de MetaMask y 6. Integración con el Módulo 04

Evaluando el flujo completo en `origin/develop` con `MODO = 'blockchain'`:

1. **Abrir Módulo 04 / Seleccionar modo Real:** Depende de editar manualmente `frontend/config/modo.js` (`'blockchain'`); no hay selector en la UI.
2. **Conectar MetaMask e identificar cuenta:** **Funciona en código** (`header.js` → `api.conectar()` → `billetera.js`).
3. **Comprobar red Ethereum Sepolia / cambiar a Sepolia:** **Incompleto en UI del Módulo 04**: `adaptador-blockchain.js` tiene `obtenerRed()` y `cambiarRed()`, pero `header.js` **no** verifica `obtenerRed().esCorrecta` ni muestra alerta/botón para llamar `api.cambiarRed()`. Además, `cambiarRed()` no contempla `wallet_addEthereumChain` si MetaMask devuelve `4902` (`SEPOLIA_NO_ANADIDA`).
4. **Consultar proyectos, hitos, roles y eventos:** **Falla (`NO_IMPLEMENTADO`)** — `misProyectos`, `obtenerProyecto`, `obtenerHitos`, `obtenerRol`, `obtenerHistorial` y `obtenerSaldoToken` no están implementados en `adaptador-blockchain.js`.
5. **Crear proyecto y presentar evidencia (firma de transacción + `tx.wait()`):** **Falla (`NO_IMPLEMENTADO`)** — no existen direcciones desplegadas, ABI en `adaptador-blockchain.js`, instancia de `ethers.Contract` con `Signer`, ni actualización tras confirmación real.

---

## 7. Tabla de funcionalidades (MetaMask + Módulo 04 en `origin/develop`)

| Funcionalidad | Estado | Rama de origen | Archivo | Acción recomendada |
|---|---|---|---|---|
| Detección MetaMask (EIP-6963 / `window.ethereum`) | **IMPLEMENTADO** | `feature/02-metamask` | `frontend/shared/wallet/billetera.js` | Reutilizar tal cual |
| Conexión / desconexión de cuenta | **IMPLEMENTADO** | `feature/02-metamask` + `refactor/04` | `adaptador-blockchain.js`, `header.js` | Reutilizar |
| Detección de cambios de cuenta y red | **IMPLEMENTADO** | `feature/02-metamask` + `refactor/04` | `adaptador-blockchain.js`, `header.js` | Reutilizar |
| Detección de red Sepolia y cambio de red | **IMPLEMENTADO PARCIALMENTE** | `feature/02-metamask` | `adaptador-blockchain.js`, `header.js` | Mostrar aviso/botón `cambiarRed()` en `header.js` y soporte `4902` |
| Carga de `ethers.js v6` (`6.15.0`) | **IMPLEMENTADO** | `feature/02-metamask` | `frontend/shared/blockchain/ethers.js` | Reutilizar |
| Lecturas de `HitoFund` y `HitoFundToken` | **PENDIENTE** | `feature/02-interfaz-mocks` | `frontend/shared/blockchain/adaptador-blockchain.js` | Implementar en Módulo 02 con ABI + direcciones Sepolia |
| Firma de transacciones (`crearProyecto`, `presentarEvidencia`, `cancelar`) | **PENDIENTE** | `feature/02-interfaz-mocks` | `frontend/shared/blockchain/adaptador-blockchain.js` | Implementar con `BrowserProvider.getSigner()` y `tx.wait()` |
| Configuración de direcciones desplegadas y ABI | **PENDIENTE** | — | `frontend/shared/api/contrato.js` / `frontend/config/` | Desplegar M01 en Sepolia y registrar direcciones (M02) |
| Integración contratos Solidity (M01) | **NO VERIFICABLE** | `feature/01-contratos` | `contracts/core/HitoFund.sol` | Compilar, desplegar en Sepolia y probar E2E |

---

## 8. Problemas de compatibilidad detectados

1. **Bloqueo funcional total en modo `'blockchain'`:** Todas las lecturas/escrituras de `HitoFund` y `htPEN` en `adaptador-blockchain.js` lanzan `NO_IMPLEMENTADO`.
2. **Falta de aviso de red incorrecta en `header.js`:** Si MetaMask está en otra red, `header.js` no llama `api.obtenerRed()` ni ofrece un botón para `api.cambiarRed()`; `obtenerSaldoToken()` simplemente captura el error y muestra `—`.
3. **Ausencia de `wallet_addEthereumChain` ante error `4902`:** `cambiarRed()` lanza `SEPOLIA_NO_ANADIDA`, pero ninguna pantalla del Módulo 04 maneja ese error guiando o agregando la red.
4. **Rama local `feature/04-executor` desfasada:** La copia local no refleja el PR #4 ya fusionado en `origin/develop`; cualquier trabajo futuro del Módulo 04 debe partir de `origin/develop`.

---

## 9. Archivos reutilizables sin duplicación

- `frontend/shared/wallet/billetera.js` (`detectarMetaMask`, `errorDeBilletera`)
- `frontend/shared/blockchain/ethers.js` (`cargarEthers` v6.15.0)
- `frontend/shared/blockchain/adaptador-blockchain.js` (base de billetera, red y eventos ya conectada a `api`)
- `frontend/shared/api/index.js`, `contrato.js`, `errores.js`, `formato.js`, `interfaz.js`
- `frontend/executor/js/interfaz-ejecutor.js` y `frontend/shared/evidence/hash.js`

---

## 10. Riesgos de integración

- **Riesgo de desincronización de ramas:** Trabajar sobre la rama local `feature/04-executor` antigua reintroduciría archivos eliminados en PR #4 (`hitofund-api.js`, `real-adapter.js`, `mock-adapter.js`).
- **Riesgo en `obtenerHistorial` con RPC público/MetaMask:** Al implementar eventos en `adaptador-blockchain.js`, consultar logs desde el bloque 0 en Sepolia puede exceder límites de rango de RPC; se deberá registrar el bloque de despliegue.

---

## 11. Pruebas realizadas y resultados

- **Inspección Git y revisión de código real en `origin/develop`:** Verificada sin modificar archivos ni ramas.
- **Pruebas en blockchain real (Sepolia):** **No ejecutadas / No verificables** porque `adaptador-blockchain.js` aún no implementa los métodos de contrato ni existen direcciones desplegadas en el repositorio.

---

## 12. Recomendación técnica final

**Recomendación:** **Completar parcialmente** *(integrar y completar sobre `origin/develop`)*.

- **A. ¿El Módulo 04 ya tiene integración completa con MetaMask?** **No.** Solo tiene conectada la gestión de cuenta/red en `header.js` vía `api`; las operaciones de proyectos, hitos, evidencias y saldo `htPEN` fallan con `NO_IMPLEMENTADO` en modo `'blockchain'`.
- **B. ¿Qué funcionalidades de MetaMask ya están implementadas en otras ramas?** En `feature/02-metamask` (ya en `origin/develop`) están implementadas: detección EIP-6963/`window.ethereum`, `conectar`, `desconectar`, `obtenerCuenta`, `obtenerRed`, `cambiarRed`, `obtenerSaldoEth`, `obtenerTiempo`, `escuchar` (`accountsChanged`/`chainChanged`) y carga de `ethers@6.15.0`.
- **C. ¿Qué funcionalidades faltan realmente?** Implementar en `adaptador-blockchain.js` (M02) todas las lecturas/escrituras de `HitoFund` y `HitoFundToken` con ABI, direcciones desplegadas en Sepolia, `Signer` + `tx.wait()` y lectura de eventos; además de añadir en `header.js` (M04) el indicador/botón de cambio a Sepolia cuando `obtenerRed().esCorrecta` sea `false`.
- **D. ¿Podemos reutilizar `feature/02-metamask` sin duplicar código?** **Sí.** Ya está fusionada en `origin/develop` y conectada a `frontend/shared/api/index.js`.
- **E. ¿Qué archivos concretos habría que modificar para completar la integración?**
  1. `frontend/shared/api/contrato.js` (o config de despliegue): direcciones desplegadas en Sepolia y ABI.
  2. `frontend/shared/blockchain/adaptador-blockchain.js`: implementar lecturas, escrituras con `Signer`, traducción de `revert` (`errorDesdeMotivo`) y eventos.
  3. `frontend/shared/navigation/header.js`: verificar `api.obtenerRed()` y ofrecer botón `api.cambiarRed()` en modo `'blockchain'`.
  4. `frontend/config/modo.js`: cambiar `MODO = 'blockchain'` cuando se pruebe en Sepolia.
- **F. ¿Qué pruebas necesitamos ejecutar antes de considerar terminado el Módulo 04?**
  1. Pruebas unitarias y Mock existentes (`tests/evidence/hash-and-metadata.test.mjs`, `tests/executor/executor-flow.test.mjs`, `tests/blockchain/billetera.html`) sobre `origin/develop`.
  2. Pruebas en vivo en **Ethereum Sepolia** con MetaMask: cambio de red, conexión/cambio de cuenta, `crearProyecto()` con confirmación real, `presentarEvidencia()` y lectura de eventos en Etherscan.

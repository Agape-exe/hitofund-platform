# Auditoría Técnica Postimplementación — HitoFund Módulo 04 (Ejecutor)

> **Nota (16/12/2026):** este documento describe el estado anterior a la migración a la interfaz común. `hitofund-api.js`, `constants.js`, `mock-adapter.js` y `real-adapter.js` ya no existen; ver la sección 9 de `04-executor.md`.

**Rama auditada:** `feature/04-executor`  
**Fecha:** 2026-12-16  
**Alcance:** Contratos del Módulo 01 (`HitoFund.sol`, `HitoFundTypes.sol`, `HitoFundToken.sol`), adaptadores (`real-adapter.js`, `mock-adapter.js`, `hitofund-api.js`, `constants.js`), utilidades (`hash.js`, `validation.js`, `money.js`) y pantallas (`frontend/executor/*`).

---

## 1. Resumen Ejecutivo

La implementación del Módulo 04 es consistente con el modelo de negocio y las firmas Solidity del Módulo 01. Durante la auditoría técnica se detectaron **3 hallazgos de código** (1 **ALTO** y 2 **MEDIO**) en `real-adapter.js`, `validation.js` y `project-detail.js`, los cuales fueron corregidos y cubiertos con pruebas unitarias en `feature/04-executor`.

No obstante, **las operaciones reales contra Ethereum Sepolia no han podido ejecutarse** porque los módulos compartidos del **Módulo 02** (direcciones desplegadas, ABI definitivo y `ethers.js v6` en el navegador) y del **Módulo 03 / 05** aún no están integrados en el repositorio. Por ello, el dictamen técnico es **APROBADO CON OBSERVACIONES**.

---

## 2. Compatibilidad con Módulo 01 (`HitoFund.sol`, `HitoFundTypes.sol`, `HitoFundToken.sol`)

Se contrastó cada firma en `HITOFUND_ABI_MINIMO` (`real-adapter.js`) frente a los contratos Solidity:

| Elemento | Contrato Módulo 01 | Módulo 04 (`real-adapter.js` / `constants.js`) | Estado |
|---|---|---|---|
| `crearProyecto(DatosProyecto, string[], uint256[], uint256[])` | Tupla de 9 campos + 3 arreglos paralelos, retorna `uint256 id` | Orden, tipos (`uint8`, `address`, `uint256`, `bytes32`) y retorno idénticos | Compatible |
| `presentarEvidencia(uint256, uint256, string, bytes32)` | Solo ejecutor, `EnEjecucion`, `indiceHito == hitoActual`, `Pendiente \| Rechazado`, `block.timestamp <= h.fechaLimite` | Parámetros, índice base 0 y validaciones previas idénticas | Compatible |
| `obtenerProyecto(uint256)` | Tupla `Proyecto` de 19 campos | Tupla de 19 campos en orden exacto | Compatible |
| `obtenerHitos(uint256)` | Arreglo `Hito[]` de 9 campos por elemento | Arreglo de 9 campos en orden exacto | Compatible |
| `cancelar(uint256)` | Solo ejecutor en `EsperandoVerificador` / `Financiando` / `EnEjecucion` (sin revisión vigente) | Misma firma y misma restricción en UI | Compatible |
| Enums `Categoria`, `EstadoProyecto`, `EstadoHito` | `0..3`, `0..6`, `0..3` | Mapeo numérico 1:1 en `constants.js` | Compatible |
| Eventos `ProyectoCreado`, `EvidenciaPresentada` | Campos indexados y no indexados | Declarados en ABI y parseados en `receipt.logs` | Compatible |
| Decimales de `HitoFundToken` | `decimals() = 6` (`htPEN`) | `TOKEN_DECIMALES = 6`, `BigInt` en unidades mínimas | Compatible |

**Observación (INFORMATIVO):** `HitoFund.sol` usa `require(..., "mensaje")` en lugar de errores personalizados (`error ...()`). El adaptador captura y normaliza `err.reason` / `err.shortMessage`.

---

## 3. Compatibilidad con las Interfaces Compartidas

- `frontend/shared/evidence/hash.js` (`calcularHash(archivo)`) cumple la firma acordada y es reutilizable directamente por el **Módulo 05 (Verificador)**.
- `frontend/shared/api/hitofund-api.js` encapsula `MockHitoFundAdapter` y `RealHitoFundAdapter` bajo los mismos métodos (`obtenerProyectos`, `obtenerProyecto`, `obtenerHitos`, `crearProyecto`, `presentarEvidencia`, `cancelarProyecto`, `obtenerRol`, `obtenerSaldo`).

---

## 4. Auditoría del Adaptador Real (`real-adapter.js`)

### Estado de operaciones

| Operación | Estado técnico | Observación |
|---|---|---|
| Inicialización `ethers.js v6` y `estaConfigurado()` | **Preparada** | Requiere cargar `ethers.js v6` e inyectar direcciones de Módulo 02. |
| Conexión MetaMask (`eth_requestAccounts`) | **Preparada** | Implementada; requiere navegador con MetaMask. |
| Detección de Sepolia (`chainId === 11155111`) | **Preparada** | Verifica red antes de firmar; no solicita `wallet_switchEthereumChain` automáticamente (delegado a Módulo 02). |
| Lecturas públicas mediante RPC (`JsonRpcProvider`) | **Corregida y preparada** | Corregido: antes exigía `window.ethereum` para leer; ahora soporta `this.rpcUrl` como fallback. |
| Escrituras con `Signer` + `await tx.wait()` | **Preparada** | Nunca simula éxito; espera confirmación y verifica `receipt.status === 1`. |
| Manejo de transacciones revertidas / rechazadas | **Corregida y preparada** | Añadido `_normalizarErrorTx()` para `ACTION_REJECTED` (4001) y `err.reason`. |
| `obtenerRol(id, cuenta)` | **Corregida y preparada** | Faltaba en `RealHitoFundAdapter` (hallazgo ALTO); implementada. |
| Cambio de cuenta / red (`accountsChanged`, `chainChanged`) | **Corregida y preparada** | Añadido `registrarEventosBilletera()` para sincronizar `cuentaActiva`. |
| Obtención de ID y eventos (`ProyectoCreado`, `EvidenciaPresentada`) | **Preparada** | Parsea `receipt.logs`; si el evento no aparece, recurre a `totalProyectos()` (riesgo bajo de carrera si hay tráfico simultáneo). |

**Importante:** Ninguna operación contra Sepolia ha sido ejecutada en vivo por ausencia de contrato desplegado del Módulo 02.

---

## 5. Auditoría SHA-256 y Metadatos (`hash.js`)

- **Bytes originales:** `leerBytesArchivo` lee `ArrayBuffer` / `Uint8Array` / `File.arrayBuffer()` sin usar el nombre del archivo ni representaciones textuales.
- **Formato:** `bufferAHexBytes32` produce exactamente `0x` + 64 caracteres hexadecimales en minúsculas (`bytes32`).
- **Metadatos deterministas:** `generarMetadatosYHash` serializa con `JSON.stringify(obj, null, 2)`, codifica a UTF-8 con `TextEncoder` y calcula el SHA-256 sobre esos bytes exactos. En `create-project.js`, cualquier edición posterior del formulario invalida el hash congelado.
- **Archivos vacíos y errores:** Devuelve el SHA-256 estándar de 0 bytes (`0xe3b0c4...b855`) con bandera `vacio: true`, y lanza errores claros ante `null` o ausencia de `crypto.subtle`.
- **Limitación inherente (INFORMATIVO):** En `create-project.html`, `metadatosURI` es ingresado manualmente tras subir el JSON a Drive; el contrato no puede verificar en cadena que el enlace de Drive apunte al mismo JSON hasta que el Módulo 05 lo descargue y recalcule su hash.

---

## 6. Auditoría de Validaciones (`validation.js`, `money.js`)

- `1 <= hitos <= 10`, montos positivos en `BigInt` con máximo 6 decimales, suma exacta contra `meta`, fechas estrictamente crecientes (`ahora < aceptacion < financiacion < hito1 < ... < hitoN`).
- Validación de dirección Ethereum (`^0x[0-9a-fA-F]{40}$`), distinta de `address(0)` y distinta del ejecutor.
- `puedePresentarEvidencia` replica exactamente las precondiciones de `HitoFund.sol`: solo ejecutor, estado `EnEjecucion`, `indiceHito === hitoActual`, estado `Pendiente` o `Rechazado`, y `ahora <= fechaLimite`; bloquea hitos futuros, vencidos, aprobados y en revisión (`EnRevision`).
- **Hallazgo MEDIO corregido:** `plazoRevisionSegundos` aceptaba decimales (`Number.isFinite`); se endureció a `Number.isInteger(plazoRevision) && plazoRevision > 0` para evitar `RangeError` al convertir a `BigInt` en el contrato.

---

## 7. Hallazgos de Seguridad y Clasificación

| ID | Severidad | Componente | Descripción | Estado |
|---|---|---|---|---|
| SEC-01 | **ALTO** | `real-adapter.js` | `RealHitoFundAdapter` no implementaba `obtenerRol()`, provocando `TypeError` al cambiar a modo real en `project-detail.js`. Además, las lecturas exigían `window.ethereum` ignorando `rpcUrl`. | **Corregido** |
| SEC-02 | **MEDIO** | `project-detail.js` | Los enlaces `metadatosURI` y `evidenciaURI` solo usaban `escapeHtml()`, permitiendo esquemas `javascript:` en atributos `href`. Se añadió `sanitizarUrlSegura()` (solo `http:`/`https:`). | **Corregido** |
| SEC-03 | **MEDIO** | `validation.js` | `plazoRevisionSegundos` permitía valores no enteros, causando posible fallo en `BigInt(...)` al invocar `crearProyecto`. Se exigió `Number.isInteger(...)`. | **Corregido** |
| SEC-04 | **BAJO** | `real-adapter.js` | Fallback a `totalProyectos()` si `ProyectoCreado` no está en `receipt.logs` podría devolver un ID concurrente en redes públicas. | **Documentado** |
| SEC-05 | **INFORMATIVO** | `mock-adapter.js` / `evidence.js` | El estado del Mock vive en `localStorage` (manipulable en DevTools); en producción la autoridad definitiva es `HitoFund.sol`. | **Documentado** |

No se detectaron actualizaciones visuales optimistas antes de confirmar transacciones, ni exposición de claves privadas o datos personales, ni envíos duplicados (botones deshabilitados durante `await`).

---

## 8. Pruebas Ejecutadas (Distinción por Tipo)

1. **Pruebas Unitarias (`node --test`):** **16/16 aprobadas** (`tests/evidence/hash-and-metadata.test.mjs` y `tests/executor/executor-flow.test.mjs`), cubriendo SHA-256, metadatos JSON, aritmética `BigInt` de 6 decimales, validaciones de formulario, permisos de hitos, errores del adaptador y paridad de interfaz de `RealHitoFundAdapter`.
2. **Pruebas con Adaptador Mock:** **Aprobadas** dentro de `executor-flow.test.mjs` (creación en `EsperandoVerificador`, rechazo de transacción simulado, reenvío de hito rechazado a `EnRevision`).
3. **Verificación HTTP local (equivalente a Live Server):** **Aprobada** (`200 OK` en los 4 HTML, CSS y módulos JS).
4. **Pruebas de Integración entre módulos (M02/M03/M05):** **No ejecutadas** (módulos aún no integrados en `develop`).
5. **Pruebas en Blockchain Real (Sepolia):** **No ejecutadas** (pendiente despliegue y entrega de ABI/direcciones del Módulo 02).

---

## 9. Errores Encontrados y Correcciones Realizadas

- **Errores encontrados:** ausencia de `obtenerRol()` en `RealHitoFundAdapter`, dependencia innecesaria de `window.ethereum` para lecturas RPC, falta de listeners `accountsChanged`/`chainChanged` y normalización de errores ethers.js v6, falta de validación de protocolo en `href` de `project-detail.js`, y validación no entera de `plazoRevisionSegundos`.
- **Correcciones realizadas en `feature/04-executor`:** actualizados `frontend/shared/blockchain/real-adapter.js`, `frontend/shared/evidence/validation.js`, `frontend/executor/js/project-detail.js` y ampliado `tests/executor/executor-flow.test.mjs` (de 15 a 16 pruebas).

---

## 10. Dependencias Pendientes

1. **Módulo 02:** Direcciones desplegadas de `HitoFund` y `HitoFundToken` en Sepolia, carga de `ethers.js v6` y archivo de configuración compartido.
2. **Módulo 03:** Enlaces finales de navegación hacia Inicio y Catálogo público.
3. **Módulo 05:** Pruebas integrales de lectura de `metadatosURI`/`evidenciaURI` y verificación SHA-256 cruzada.

---

## 11. Estado Final de Preparación para Integración

**Dictamen:** **APROBADO CON OBSERVACIONES**

El Módulo 04 está técnicamente sólido, alineado con los contratos del Módulo 01 y listo para integrarse en `develop` mediante Pull Request. La aprobación definitiva de extremo a extremo queda sujeta a la ejecución de pruebas reales en Ethereum Sepolia una vez integrado el Módulo 02.

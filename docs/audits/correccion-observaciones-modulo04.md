# Auditoría e Informe de Corrección de Observaciones — Módulo 04 (Ejecutor)

**Repositorio:** `Agape-exe/hitofund-platform`  
**Rama:** `fix/04-executor-review` (basada en `origin/develop` `9a77790`)  
**Fecha:** 2026-12-18

---

## 1. Resumen ejecutivo

Se atendieron las **12 observaciones técnicas** (`1` a `11`, incluyendo `6B`) de la revisión del Módulo 04 sobre la rama `fix/04-executor-review`, sin modificar contratos Solidity ni los módulos 01, 02, 03 o 05, y manteniendo `MODO = 'mock'` y el adaptador blockchain intactos. Las **30 pruebas automatizadas** (`node --test`) aprobaron sin fallos.

---

## 2. Archivos modificados y creados

- **Creado:** `frontend/shared/evidence/html.js` (utilidad centralizada `escapeHtml`).
- **Modificados:**
  - `frontend/shared/evidence/money.js`
  - `frontend/shared/evidence/validation.js`
  - `frontend/shared/evidence/hash.js`
  - `frontend/shared/evidence/index.js`
  - `frontend/shared/navigation/header.js`
  - `frontend/executor/create-project.html`
  - `frontend/executor/index.html`
  - `frontend/executor/evidence.html`
  - `frontend/executor/js/create-project.js`
  - `frontend/executor/js/evidence.js`
  - `frontend/executor/js/dashboard.js`
  - `frontend/executor/js/project-detail.js`
  - `tests/evidence/hash-and-metadata.test.mjs`
  - `tests/executor/executor-flow.test.mjs`

---

## 3. Descripción y comparación antes/después de cada observación

| Obs | Antes | Después |
|---|---|---|
| **1** (`money.js`) | `.replace(/,/g, "")` convertía `"1,5"` en `15`. | Gramática estricta: comas solo cada 3 dígitos (`/^\d{1,3}(,\d{3})+(\.\d+)?$/`) o sin comas (`/^\d+(\.\d+)?$/`), rechazando `"1,5"`, `"2,40,0"`, `"1,,000"` y `number`. |
| **2** (`create-project.js`) | Cambiar de cuenta conservaba el hash de metadatos generado para la cuenta anterior. | `metadataCongelada` guarda `ejecutorDireccion`; `sincronizarCuentaUI()` y `manejarPublicacion()` llaman a `debeInvalidarMetadatosPorCuenta()` e invalidan hash/JSON si la cuenta cambió. |
| **3** (`create-project.js`) | Tras publicar, `finally` reactivaba el botón permitiendo duplicados. | Guardas `publicando` + `proyectoPublicado`: bloquea envíos simultáneos, re-habilita solo si falla/rechaza firma, y tras confirmar limpia el formulario y mantiene bloqueado el botón (`"Proyecto publicado"`). |
| **4** (`create-project.js`) | `window.confirm` mostraba el texto crudo ingresado. | `construirConfirmacionProyecto()` usa `parsearMontoToken()` + `formatearMontoToken()` para mostrar la meta y cada hito exactamente como se enviarán al contrato. |
| **5** (`validation.js`) | Aceptaba `http:` y usaba `host.includes("drive.google.com")`. | Exige `https:`, compara igualdad exacta contra `["drive.google.com", "docs.google.com"]` y muestra advertencia visible para enlaces HTTPS externos. |
| **6** (`create-project.js`, `evidence.js`, `dashboard.js`, `project-detail.js`) | Mostraban `err.message` crudo. | Usan `comoHitoFundError(err).mensaje` para mostrar mensajes comprensibles y conservan `console.error` para depuración. |
| **6B** (`hash.js`, `evidence.html`, `evidence.js`) | Cargaba archivos de cualquier tamaño en memoria. | Límite de `50 MiB` (`MAX_TAMANO_EVIDENCIA_BYTES`) validado **antes** de `arrayBuffer()`, justificado porque `crypto.subtle.digest` en navegadores no soporta streaming incremental. |
| **7** (`validation.js`) | Aceptaba categorías fuera de `0..3`. | Valida contra `CATEGORIAS` (`frontend/shared/api/contrato.js`), rechazando negativos, fraccionarios, vacíos y `>= 4`. |
| **8** (`validation.js`) | Sin tope superior para fechas o plazo de revisión. | Documenta que `HitoFund.sol` no fija techo en `uint256` y aplica topes compatibles: `MAX_PLAZO_REVISION_DIAS = 90` y `MAX_HORIZONTE_SEGUNDOS = 5 años`. |
| **9** (`create-project.html`, `create-project.js`, `index.html`) | Usaban `"Demo"` en ejemplos y botón de reinicio. | Reemplazados por `"Ejemplo"` y `"Reiniciar datos de ejemplo"`. |
| **10** (`html.js` + consumidores) | `escapeHtml()` duplicada en 5 archivos y sin escapar `'` en 2 de ellos. | Centralizada en `frontend/shared/evidence/html.js` escapando `&`, `<`, `>`, `"` y `'`. |
| **11** (`tests/`) | Faltaban pruebas de bordes y límites. | Añadidas pruebas reales para los 12 escenarios solicitados. |

*(Nota: La Observación 12 no fue implementada por corresponder al Módulo 05, según restricción explícita.)*

---

## 4. Pruebas ejecutadas y compatibilidad

- **Comando:** `node --test tests/evidence/hash-and-metadata.test.mjs tests/executor/executor-flow.test.mjs tests/blockchain/blockchain-adapter.test.mjs`
- **Resultado:** **32/32 aprobadas** (`pass 32, fail 0`, `skipped 0`).
- **Compatibilidad:** `MODO = 'mock'` intacto, adaptador Mock operativo, adaptador Blockchain con `tx.wait()` sin cambios de ABI ni direcciones inventadas, módulos 01/02/03/05 sin alteraciones.
- **Riesgo residual:** Las transacciones reales en **Ethereum Sepolia** siguen pendientes de despliegue oficial de contratos en `frontend/config/contratos.js` (no se ejecutaron transacciones reales en Sepolia durante esta corrección).

---

## 5. Addendum — Corrección de Hallazgos `NEW-01`, `NEW-02` y `NEW-03` (Segunda Auditoría PR #8)

### NEW-01 — Máquina de estados de publicación (`frontend/executor/js/estado-publicacion.js` + `create-project.js`)
- **Problema:** Si `alEnviar(txHash)` emitía la transacción y `tx.wait()` fallaba por timeout/RPC, `finally` reactivaba `btnPublish` permitiendo duplicados.
- **Solución:** Se implementó `crearControladorPublicacion()` con 4 estados explícitos:
  1. **ESTADO A (error previo al envío / rechazo de firma sin `txHash`):** vuelve a `'inicial'` y habilita el reintento.
  2. **ESTADO B (transacción emitida, confirmación incierta por timeout/RPC):** pasa a `'incierta'`, conserva `txHash`, mantiene bloqueado el botón (`"Confirmación pendiente"`), muestra advertencia con enlace a Etherscan Sepolia y botón de consulta de solo lectura `consultarEstadoPendiente()` (vía `api.obtenerHistorial`) sin reenviar transacciones.
  3. **ESTADO C (confirmada `status === 1`):** pasa a `'confirmada'`, muestra recibo con enlace al detalle, limpia el formulario y bloquea nuevos envíos.
  4. **ESTADO D (reversión definitiva `status === 0` / `origen === 'contrato'`):** limpia el intento fallido y permite reintentar de forma segura.

### NEW-02 — Normalización de errores en lecturas (`evidence.js`, `project-detail.js`)
- Se reemplazó `err.message` por `comoHitoFundError(err).mensaje` (conservando `console.error("[HitoFund]", err)`) en los 4 bloques `catch` identificados: `evidence.js` (`cargarContexto`) y `project-detail.js` (`cargarDetalle`, historial y `refrescar`).

### NEW-03 — Rechazo de credenciales embebidas en URL (`validation.js`)
- `validarEnlaceDrive()` utiliza `new URL(limpio)` y rechaza cualquier enlace con `url.username || url.password` no vacíos, manteniendo HTTPS obligatorio, hosts exactos (`drive.google.com`, `docs.google.com`) y advertencia para enlaces HTTPS externos.

---

## 6. Dictamen

**APROBADO** — Las observaciones 1–11 y los hallazgos `NEW-01`, `NEW-02` y `NEW-03` quedaron resueltos, cubiertos por **32/32 pruebas automatizadas** y listos en `fix/04-executor-review` (PR #8).

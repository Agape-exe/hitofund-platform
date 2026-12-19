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

## 6. Addendum — Corrección de Hallazgos `AUD-3-01`, `AUD-3-02` y `AUD-3-03` (Tercera Auditoría PR #8)

### AUD-3-01 — Exclusión mutua síncrona en `manejarPublicacion()`
- **Causa raíz:** `manejarPublicacion()` ejecutaba `await api.obtenerCuenta()` y `await ahoraCadena()` antes de deshabilitar `btnPublish` y antes de que `controladorPublicacion.publicar()` cambiara el estado a `'enviando'`, permitiendo que una segunda llamada concurrente modificara el recibo pendiente y reactivara el botón.
- **Solución:** Se añadió `iniciarFlujo()` / `cancelarFlujoPrevio()` y `ejecutarFlujoPublicacion()` en `frontend/executor/js/estado-publicacion.js`. Al entrar en `manejarPublicacion()`, `iniciarFlujo()` transiciona síncronamente `'inicial' -> 'validando'` y deshabilita `btnPublish` **antes del primer `await`**. Cualquier llamada concurrente recibe `{ bloqueado: true }` y retorna de inmediato sin tocar la interfaz ni el estado de la primera operación.
- **Pruebas:** 6 escenarios de concurrencia verificados (llamadas simultáneas durante `obtenerCuenta()`, `ahoraCadena()`, `tx.wait()`, error previo al envío, error de segunda llamada y timeout incierto).

### AUD-3-02 — Consulta real de recibos (`obtenerEstadoTransaccion(hashTx)`)
- **Diferencia clave:** A diferencia de `obtenerHistorial` (que solo lee eventos emitidos y no distingue transacciones pendientes, desconocidas o revertidas `status === 0`), `obtenerEstadoTransaccion(hashTx)` en `adaptador-blockchain.js` consulta `provider.getTransactionReceipt(hash)` y `provider.getTransaction(hash)` en modo de solo lectura (sin `Signer` ni firma de MetaMask).
- **Estados manejados:**
  - `'confirmada'` (`status === 1`): extrae `idProyecto` de `ProyectoCreado`, muestra recibo y mantiene bloqueado el botón.
  - `'revertida'` (`status === 0`): limpia el intento fallido y habilita reintento seguro.
  - `'pendiente'` / `'desconocida'` / error RPC / `RED_INCORRECTA`: conserva el estado `'incierta'` y `txHash`, manteniendo bloqueado el botón de publicación.
- **Compatibilidad:** Implementado tanto en `adaptador-blockchain.js` como en `adaptador-mock.js` (con `simulacion.simularEstadoTransaccion()`), preservando los 33 métodos de `METODOS_API` sin romper `tests/blockchain/pruebas-mock.js`.
- **Pruebas:** 10 escenarios cubiertos en `executor-flow.test.mjs` y `blockchain-adapter.test.mjs`.

### AUD-3-03 — Limitación al recargar la página (Informativo)
- El estado `'incierta'` y `txHash` residen únicamente en memoria; si el usuario recarga `create-project.html` mientras una transacción sigue pendiente en mempool, perderá la referencia visual en esa pestaña aunque la transacción siga viva en blockchain. Se propone como mejora futura persistir `txHash` pendiente en `sessionStorage` asociado a la cuenta y red para reanudar la consulta de recibo al recargar.

### Resultados finales de pruebas (`node --test`)
- `tests/evidence/hash-and-metadata.test.mjs` + `tests/executor/executor-flow.test.mjs` + `tests/blockchain/blockchain-adapter.test.mjs`: **35/35 aprobadas** (`pass 35, fail 0`, `skipped 0`), `git diff --check` sin errores. Sin transacciones reales en Sepolia.

---

## 7. Correcciones de la cuarta auditoría independiente (`AUD-4-01`, `AUD-4-02`, `AUD-4-03`)

### AUD-4-01 — Validación del contrato emisor de eventos en `obtenerEstadoTransaccion()`
- **Archivo:** `frontend/shared/blockchain/adaptador-blockchain.js`
- **Problema:** `obtenerEstadoTransaccion(hashTx)` decodificaba eventos `ProyectoCreado` de `receipt.logs` sin comprobar que `log.address` perteneciera al contrato `HitoFund` configurado para la red.
- **Solución:** Antes de llamar a `iface.parseLog(log)`, se valida que `contratos?.hitoFund` sea una dirección válida (`esDireccionValida`) y se normaliza con `normalizarDireccion()`. Cada entrada de `receipt.logs` se filtra exigiendo `esDireccionValida(log.address) && mismaDireccion(log.address, dirHitoFund)`. Los logs de otros contratos, sin dirección válida o que fallen al decodificar se ignoran sin lanzar excepciones y sin extraer `idProyecto`.

### AUD-4-02 — Validación del hash del recibo y manejo de `status === 1` sin `ProyectoCreado`
- **Archivos:** `frontend/shared/blockchain/adaptador-blockchain.js`, `frontend/executor/js/estado-publicacion.js`, `frontend/executor/js/create-project.js`, `frontend/shared/mocks/adaptador-mock.js`
- **Validación de hash del recibo:** En `obtenerEstadoTransaccion()`, cuando `provider.getTransactionReceipt(hashNorm)` devuelve un recibo, se comprueba `receipt.hash ?? receipt.transactionHash` mediante `esHashValido()` y `normalizarHash(...) === hashNorm`. Si el hash falta, es inválido o no coincide con `hashNorm`, el recibo se descarta devolviendo `{ estado: 'desconocida', status: null, bloque: null, idProyecto: null, hash: hashNorm, inconsistenciaRecibo: true }`, manteniendo bloqueada cualquier republicación.
- **Manejo de `status === 1` sin evento `ProyectoCreado`:** Si `receipt.status === 1` pero no se encuentra un `ProyectoCreado` válido con `idProyecto > 0` emitido por `HitoFund`, tanto el adaptador blockchain como el mock devuelven `estado: 'confirmada_sin_evento'` (`status: 1`, `idProyecto: null`). En `estado-publicacion.js`, `consultarEstadoPendiente()` exige `Number.isInteger(res.idProyecto) && res.idProyecto > 0` para pasar a `'confirmada'`; ante `'confirmada_sin_evento'`, mantiene el estado interno `'incierta'` (`puedeReintentar: false`, `txHash` preservado) y `create-project.js` conserva deshabilitado `btnPublish` mostrando un mensaje explícito al usuario.

### AUD-4-03 — Pruebas unitarias añadidas y compatibilidad Mock/Blockchain
- **Archivos:** `tests/blockchain/blockchain-adapter.test.mjs`, `tests/executor/executor-flow.test.mjs`
- **Cobertura añadida (9 escenarios):**
  1. Evento `ProyectoCreado` legítimo emitido por el contrato `HitoFund` configurado.
  2. Evento `ProyectoCreado` emitido por un contrato ajeno ignorado (`confirmada_sin_evento`, `idProyecto: null`).
  3. Recibo `status === 1` sin evento `ProyectoCreado` (`confirmada_sin_evento`).
  4. Recibo con `hash` distinto al consultado (`desconocida`, `inconsistenciaRecibo: true`).
  5. Recibo sin `hash` o con `hash` malformado (`desconocida`, `inconsistenciaRecibo: true`).
  6. Logs malformados o con error de decodificación ignorados de forma segura sin romper logs válidos.
  7. Dirección de contrato `HitoFund` no configurada no extrae `idProyecto`.
  8. `status === 1` sin evento en `crearControladorPublicacion()` conserva `txHash`, bloquea republicación (`puedeEnviar() === false`) y rechaza un segundo envío.
  9. Compatibilidad del adaptador Mock al consultar una transacción confirmada cuyo evento registrado no es `ProyectoCreado` (`solicitarFaucet()`).

### Resultados de pruebas y limitaciones pendientes
- **Ejecución (`node --test tests/evidence/hash-and-metadata.test.mjs tests/executor/executor-flow.test.mjs tests/blockchain/blockchain-adapter.test.mjs`):** **37/37 aprobadas** (`pass 37, fail 0, skipped 0`).
- **Verificación de formato (`git diff --check`):** Sin errores.
- **Limitaciones pendientes:** No se han ejecutado transacciones reales ni pruebas de integración en Ethereum Sepolia (las direcciones de contratos desplegados y la configuración final corresponden al despliegue externo). La persistencia del `txHash` pendiente tras recargar la página sigue limitada a memoria en la pestaña actual (`AUD-3-03`).

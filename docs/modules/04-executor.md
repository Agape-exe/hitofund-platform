# Módulo 04 — Ejecutor, Creación de Proyectos, Hitos y Evidencias (`HitoFund`)

**Rama Git:** `feature/04-executor`  
**Tecnologías:** HTML5, CSS3, JavaScript (ES Modules), Web Crypto API, Live Server  
**Compatibilidad contractual:** `HitoFund.sol`, `HitoFundTypes.sol`, `HitoFundToken.sol` (Módulo 01)

> **Migración a la interfaz común (16/12/2026, rama `refactor/04-usar-interfaz-comun`).** Las pantallas y la cabecera ya no usan `hitofund-api.js`, `constants.js`, `mock-adapter.js` ni `real-adapter.js` (borrados): usan solo `frontend/shared/api/index.js` (Módulo 02). Los cambios están en la [sección 9](#9-migración-a-la-interfaz-común).

---

## 1. Arquitectura del Módulo

El Módulo 04 sigue una arquitectura desacoplada en capas sin frameworks externos ni backend:

1. **Capa de Presentación (`frontend/executor/`)**: 4 páginas HTML5 + controladores ES Module (`js/`) que consumen estilos compartidos (`frontend/shared/styles/hitofund.css`) y navegación común (`frontend/shared/navigation/header.js`).
2. **Capa de Utilidades Compartidas (`frontend/shared/evidence/`)**:
   - `hash.js`: cálculo SHA-256 con Web Crypto API y generación canónica de metadatos JSON. Reutilizable por el Módulo 05 (Verificador).
   - `money.js`: aritmética monetaria exacta con `BigInt` en unidades mínimas (6 decimales, `1 htPEN = 1_000_000`), sin números de punto flotante.
   - `validation.js`: reglas de negocio alineadas con `HitoFund.sol`.
3. **Capa de Acceso a Datos**: la interfaz común del Módulo 02 (`frontend/shared/api/index.js`). El modo (mock o blockchain) se elige en `frontend/config/modo.js`. Ver `docs/modules/02-blockchain.md`.
4. **Adaptación del módulo (`frontend/executor/js/interfaz-ejecutor.js`)**: clases CSS por estado, texto del rol, hora de la cadena, lectura verificada de los metadatos e historial a partir de los eventos.

---

## 2. Estructura de Archivos

```text
docs/modules/
  04-executor-audit.md          # Diagnóstico inicial (Fase 0)
  04-executor.md                # Documentación técnica del módulo (Fase 9)
frontend/
  executor/
    index.html                  # Panel del ejecutor (Mis Proyectos)
    create-project.html         # Creación de proyectos, hitos, metadatos y publicación
    project-detail.html         # Detalle, hitos, observaciones e historial
    evidence.html               # Presentación y reenvío de evidencias
    js/
      dashboard.js
      create-project.js
      project-detail.js
      evidence.js
      interfaz-ejecutor.js      # Adaptación a la interfaz común (sin funciones nuevas)
  shared/
    api/index.js                # Interfaz común (Módulo 02): la única que usan las pantallas
    evidence/
      hash.js                   # calcularHash(archivo) y metadatos JSON
      money.js                  # Manejo exacto de 6 decimales (BigInt)
      validation.js             # Validaciones de proyecto, hitos y evidencias
      index.js                  # Exportaciones públicas
    navigation/
      header.js                 # Encabezado y selector de billetera
    styles/
      hitofund.css              # Sistema visual Web3 compartido
tests/
  evidence/
    hash-and-metadata.test.mjs  # Pruebas unitarias de SHA-256, metadatos y dinero
  executor/
    executor-flow.test.mjs      # Pruebas de validaciones, permisos y flujo con la interfaz común
```

---

## 3. Funcionalidades y Firmas Utilizadas

### 3.1 Utilidades compartidas
- `calcularHash(archivo)` → `Promise<string>`: lee los bytes crudos del `File`/`Blob`/`ArrayBuffer`/`Uint8Array` y retorna `0x` + 64 caracteres hexadecimales (SHA-256).
- `calcularHashDetallado(archivo)` → `Promise<{ hash, hashSinPrefijo, tamanoBytes, vacio }>`: útil para advertir si un archivo tiene 0 bytes.
- `construirMetadatosProyecto(params)` y `generarMetadatosYHash(obj)`: construyen el JSON y calculan el SHA-256 de los bytes UTF-8 exactos (`jsonExacto`).

### 3.2 Interfaz común (`frontend/shared/api/index.js`)
- `obtenerCuenta()`, `conectar()`, `desconectar()`, `obtenerSaldoToken()`, `obtenerTiempo()`, `escuchar()`
- `misProyectos()`, `obtenerProyecto(id)`, `obtenerHitos(id)`, `obtenerRol(id)`, `obtenerHistorial({ idProyecto })`
- `crearProyecto(datos, hitos)`
- `presentarEvidencia(id, indiceHito, enlace, hash)`
- `cancelar(id)`
- En modo simulación: `api.simulacion.listarCuentas()`, `cambiarCuenta()` y `reiniciar()`

---

## 4. Validaciones Implementadas

- **Creación de proyecto (`validarProyectoYHitos`):**
  - Cuenta ejecutora conectada válida y coincidente con el campo de ejecutor.
  - Campos obligatorios no vacíos (`titulo`, `categoria`, `descripcion`, `ejecutorNombre`, `ejecutorOrganizacion`).
  - Formato válido de dirección Ethereum para el verificador (`0x` + 40 hex), distinto de la dirección cero y distinto del ejecutor.
  - Meta positiva en formato decimal válido (máximo 6 decimales).
  - Orden temporal estricto: `ahora < fechaLimiteAceptacion < fechaLimiteFinanciacion < hito1.fechaLimite < ... < hitoN.fechaLimite`.
  - Entre 1 y 10 hitos, montos positivos y suma exacta igual a la meta total.
  - Metadatos JSON generados y congelados sin edición posterior, con enlace válido.
- **Presentación de evidencias (`puedePresentarEvidencia`):**
  - Solo el ejecutor del proyecto en estado `EnEjecucion`.
  - Solo el hito actual (`indiceHito === proyecto.hitoActual`), nunca hitos futuros ni aprobados.
  - Solo cuando el hito está `Pendiente` o `Rechazado`, y antes de `hito.fechaLimite`.
  - Bloqueado mientras el hito esté `EnRevision`.

---

## 5. Formato de Metadatos y Procedimiento SHA-256

### 5.1 Bytes exactos que se hashean
Al pulsar **"Generar metadatos JSON y calcular SHA-256"** en `create-project.html`:
1. Se construye el objeto `hitofund-metadata-v1` con título, descripción, categoría, datos del ejecutor, verificador, financiamiento y arreglo completo de hitos con sus criterios de aceptación.
2. Se serializa con `JSON.stringify(obj, null, 2)` obteniendo `jsonExacto`.
3. Se codifica `jsonExacto` a bytes UTF-8 mediante `TextEncoder` y se calcula `crypto.subtle.digest("SHA-256", bytes)`.
4. El archivo descargado (`hitofund-metadata.json`) contiene exactamente esos bytes, sin reformateo posterior. Si el usuario edita cualquier campo después, el hash congelado se invalida automáticamente.

### 5.2 Procedimiento para almacenar evidencias en Google Drive
1. Seleccionar el archivo final en `evidence.html` (o descargar `hitofund-metadata.json` en `create-project.html`).
2. Observar el hash SHA-256 calculado en pantalla.
3. Subir manualmente el archivo a una carpeta de Google Drive sin datos personales reales.
4. Configurar el enlace compartido (lectura para el verificador) y pegarlo en el campo de enlace de Drive.
5. Enviar la transacción. *Nota: el hash verifica integridad binaria contra el archivo descargado; no certifica veracidad del contenido ni garantiza permanencia del enlace en Drive.*

---

## 6. Ejecución con Live Server y Configuración Mock / Real

### 6.1 Live Server (VS Code)
1. Abrir la raíz del repositorio en VS Code.
2. Instalar/activar la extensión **Live Server**.
3. Abrir `frontend/executor/index.html` y pulsar **Go Live**.
4. Para usar cuentas simuladas, cambiar antes `MODO` a `'mock'` (ver el README). Usar el selector de billetera en la barra superior (o el panel **MODO SIMULACIÓN**) para elegir una de las 8 cuentas simuladas (`Ejecutor 1`, `Verificador 1`, ...) o `Desconectada`. Ejecutor 1 tiene los proyectos #1, #2 y #6.
5. Para restaurar los proyectos iniciales del Mock, pulsar **"Reiniciar datos demo"** (solo aparece en modo simulación). Tras reiniciar, la billetera queda desconectada.

### 6.2 Modo blockchain (Módulo 02 + Sepolia)
El modo se cambia en `frontend/config/modo.js` (`'mock'` o `'blockchain'`). El adaptador `frontend/shared/blockchain/adaptador-blockchain.js` ya implementa las 30 operaciones de la interfaz común (`ethers.js v6`, `Provider`, `Signer`, `tx.wait()`, parseo de eventos y traducción de errores) apoyado en `frontend/config/contratos.js` (`CONTRATOS_SEPOLIA`, `SEPOLIA_CHAIN_PARAMS`, `ABI_HITOFUND`, `ABI_TOKEN`). Además, `frontend/shared/navigation/header.js` detecta la red actual y ofrece el botón **"Cambiar a Sepolia"** (con manejo de error `4902`).

Mientras `CONTRATOS_SEPOLIA.hitoFund` y `CONTRATOS_SEPOLIA.token` estén vacíos, las operaciones de contrato lanzan `NO_IMPLEMENTADO` sin simular transacciones. Al registrar las direcciones desplegadas en Sepolia, las 4 pantallas funcionarán sin cambios.

---

## 7. Pruebas Ejecutadas y Resultados

Resultados tras la migración a la interfaz común (16/12/2026). Las cifras anteriores (16/16 con Node v22.16.0) están en `04-executor-integration-audit.md`.

**Node.js** (`node --test tests/evidence/hash-and-metadata.test.mjs tests/executor/executor-flow.test.mjs tests/blockchain/blockchain-adapter.test.mjs`): **20/20 aprobadas** (incluyendo 4 pruebas unitarias del adaptador blockchain con proveedor EIP-1193 y `ethers` simulados).

| Escenario | Resultado obtenido |
|---|---|
| Datos incompletos / dirección inválida / verificador = ejecutor | Aprobado (rechaza publicación) |
| Cero hitos / once hitos / suma incorrecta / fechas desordenadas | Aprobado (rechaza con mensaje específico) |
| Mismo archivo / archivo modificado / archivo vacío / entrada nula | Aprobado (hash idéntico / distinto / estándar vacío / error controlado) |
| Integridad de metadatos JSON y aritmética `BigInt` 6 decimales | Aprobado |
| Crear proyecto con la interfaz común (mock): nace en `EsperandoVerificador` | Aprobado |
| Firma rechazada: `FIRMA_RECHAZADA`, sin mostrar éxito y sin cambiar el hito | Aprobado |
| Hito pendiente / rechazado / futuro / vencido / cuenta incorrecta, y reenvío real a `EnRevision` (intento 2) | Aprobado |
| Adaptadores mock y blockchain completos; blockchain lanza `NO_IMPLEMENTADO` en `crearProyecto` | Aprobado |

**Navegador** (servidor estático local, equivalente a Live Server): `tests/blockchain/index.html` 60/60 y `tests/blockchain/billetera.html` 18/18. Además se recorrieron las 4 pantallas en modo mock:
- Panel: proyectos de Ejecutor 1, KPI, filtro por estado, búsqueda, cuentas sin proyectos, billetera desconectada, cambio de cuenta desde la cabecera y desde el panel de simulación, y "Reiniciar datos demo".
- Crear: errores por campo, ejemplo, metadatos y SHA-256 (se invalidan al editar), y publicación del proyecto #7.
- Detalle: descripción, nombres y criterios del proyecto recién creado; rol y aviso de solo lectura con otras cuentas; historial de eventos; sin "Cancelar" durante una revisión vigente y con "Cancelar" cuando vence (tiempo adelantado).
- Evidencia: reenvío en #6 y presentación nueva en #2 con archivos de `mocks/archivos/evidencias/` (hash igual al documentado), firma rechazada, red incorrecta y plazo vencido.
- Cancelar: #1 (en financiación) pasa a Cancelado.
- Metadatos: una copia local alterada no se muestra; tras reiniciar el mock, la copia de un proyecto anterior no se asocia al nuevo #7.

**No comprobado:** modo blockchain con MetaMask real, descarga del JSON de metadatos, y lectura de un archivo público real de Google Drive (ver la sección 8).

---

## 8. Limitaciones y Dependencias Pendientes

- **Módulo 02 (despliegue en Sepolia):** el adaptador blockchain ya implementa las operaciones de contrato y token en código, pero faltan las direcciones desplegadas en `frontend/config/contratos.js` y la validación en vivo sobre Sepolia.
- **Pendiente del equipo: dónde publicar los metadatos.** La descripción, los nombres y los criterios no están en el contrato, solo en el JSON de `metadatosURI`:
  - La copia local que guarda "Crear proyecto" solo existe en el navegador donde se creó. Otras cuentas, equipos o navegadores (por ejemplo, el verificador) no la tienen.
  - Leer Google Drive con `fetch` desde la página no sirve tal como está. Comprobado el 16/12/2026 con un identificador inexistente desde `http://127.0.0.1`: el enlace `/file/d/<id>/view` responde una página HTML del visor (permite CORS, pero esos bytes nunca son el JSON, así que el hash no coincide), y los enlaces de descarga `/uc?export=download&id=<id>` y `drive.usercontent.google.com/download` los bloquea el navegador por CORS (sin `Access-Control-Allow-Origin`). No se probó con un archivo público real.
  - Hay que acordar un lugar que sirva el archivo tal cual y permita CORS, o aceptar que fuera del navegador de origen se muestren los textos de respaldo.
- **Formato de los metadatos:** este módulo genera `hitofund-metadata-v1` (`hitos[].criterioAceptacion`, `ejecutor.nombre`); los ejemplos del mock usan `hitos[].criterio`. La lectura acepta ambos; falta unificarlo.
- **Módulo 03 (Inicio y Catálogo):** se incluyó una barra de navegación propia y estilos base en `frontend/shared/` para operación autónoma en Live Server; al integrar con `develop`, se unificará con los enlaces del catálogo público.
- **Módulo 05 (Verificador):** podrá importar directamente `calcularHash` desde `frontend/shared/evidence/hash.js`.

---

## 9. Migración a la interfaz común

Acordada entre los Estudiantes 2 y 4. Sin funciones nuevas ni rediseño; se conservan las validaciones, los estilos y el cálculo de hash.

**Archivos borrados:** `frontend/shared/api/hitofund-api.js`, `frontend/shared/api/constants.js`, `frontend/shared/mocks/mock-adapter.js`, `frontend/shared/blockchain/real-adapter.js`, `deliverables/HitoFund_Modulo04_Ejecutor.zip` y `deliverables/EXPORTACION_MODULO04.md` (el ZIP era una copia de los archivos anteriores).

**Equivalencias:**

| Antes | Ahora |
|---|---|
| `obtenerCuentaActiva()` (síncrona) | `await api.obtenerCuenta()` |
| `conectarBilletera(dir)` / `desconectarBilletera()` | mock: `api.simulacion.cambiarCuenta(dir)` + `api.conectar()`; blockchain: `api.conectar()`; `api.desconectar()` |
| `obtenerSaldo(cuenta)` (texto) | `api.obtenerSaldoToken()` (`bigint`) |
| `obtenerModo()` / `cambiarModo()` | `api.modo` / `frontend/config/modo.js` |
| `reiniciarMock()` | `api.simulacion.reiniciar()` |
| `obtenerProyectos()` filtrado por ejecutor | `(await api.misProyectos()).comoEjecutor` |
| `obtenerProyecto(id)` con `hitos` | `api.obtenerProyecto(id)` + `api.obtenerHitos(id)` |
| `obtenerRol()` → `'Ejecutor'` | `api.obtenerRol(id)` → `'ejecutor'` (se muestra con `ETIQUETAS_ROL`) |
| `crearProyecto(payload)` | `api.crearProyecto(datos, hitos)` |
| `cancelarProyecto(id)` | `api.cancelar(id)` |
| `txHash`, `etherscanUrl`, `intento` | `hash`, `enlaceExplorador` (`null` en mock), `datos.intento` del evento `EvidenciaPresentada` |
| `p.transacciones` | `api.obtenerHistorial({ idProyecto })` |
| `p.descripcion`, `ejecutorNombre`, `ejecutorOrganizacion`, `hito.criterioAceptacion` | JSON de metadatos (ver abajo) |

**Diferencias visibles:**
- Montos en `bigint`; se siguen mostrando con `formatearMontoToken` ("2,400 htPEN").
- Estados y categorías por nombre (`'EnEjecucion'`, `'Universitario'`). `validation.js` compara con nombres. Los `<select>` conservan sus valores 0..n, que se traducen con `CATEGORIAS` y `ESTADOS_PROYECTO`.
- Etiquetas comunes: "Financiando" pasa a "En financiación" y "Fallido" a "Financiación fallida".
- Rol: se distingue "Financiador" de "Visitante" (antes "Financiador / Visitante").
- Las cuentas de prueba son las 8 del mock común (antes 4 propias); el panel **MODO SIMULACIÓN** aparece también en estas pantallas.
- Los plazos se comparan con `api.obtenerTiempo()` (hora simulada; reloj local si la red es incorrecta), así que "Adelantar el tiempo" afecta a estas pantallas.
- En mock no hay botón "Ver en Etherscan" y el hash `mock-tx-…` se muestra sin enlace, porque no es un hash real.

**Metadatos (descripción, nombres y criterios):**
1. Al publicar, "Crear proyecto" guarda en `localStorage` (clave `hitofund:ejecutor:metadatos`) el texto exacto del JSON, identificado por su hash.
2. Al mostrar un proyecto se usa primero esa copia y, si no existe, el contenido de `metadatosURI`.
3. En ambos casos se muestra solo si su SHA-256 coincide con `metadatosHash`; si no, quedan los textos de respaldo.
4. La copia se asocia por hash y nunca por id: si el mock se reinicia y otro proyecto recibe el mismo id, no la usa.

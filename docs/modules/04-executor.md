# Módulo 04 — Ejecutor, Creación de Proyectos, Hitos y Evidencias (`HitoFund`)

**Rama Git:** `feature/04-executor`  
**Tecnologías:** HTML5, CSS3, JavaScript (ES Modules), Web Crypto API, Live Server  
**Compatibilidad contractual:** `HitoFund.sol`, `HitoFundTypes.sol`, `HitoFundToken.sol` (Módulo 01)

---

## 1. Arquitectura del Módulo

El Módulo 04 sigue una arquitectura desacoplada en capas sin frameworks externos ni backend:

1. **Capa de Presentación (`frontend/executor/`)**: 4 páginas HTML5 + controladores ES Module (`js/`) que consumen estilos compartidos (`frontend/shared/styles/hitofund.css`) y navegación común (`frontend/shared/navigation/header.js`).
2. **Capa de Utilidades Compartidas (`frontend/shared/evidence/`)**:
   - `hash.js`: cálculo SHA-256 con Web Crypto API y generación canónica de metadatos JSON. Reutilizable por el Módulo 05 (Verificador).
   - `money.js`: aritmética monetaria exacta con `BigInt` en unidades mínimas (6 decimales, `1 htPEN = 1_000_000`), sin números de punto flotante.
   - `validation.js`: reglas de negocio alineadas con `HitoFund.sol`.
3. **Capa de Acceso a Datos (`frontend/shared/api/`, `mocks/`, `blockchain/`)**:
   - `HitoFundAPI` expone una interfaz única que delega en `MockHitoFundAdapter` (por defecto, persistencia en `localStorage`) o en `RealHitoFundAdapter` (`ethers.js v6` + MetaMask + Sepolia).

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
  shared/
    api/
      constants.js              # Enums y cuentas demo sintéticas
      hitofund-api.js           # Fachada Mock / Real
    blockchain/
      real-adapter.js           # Adaptador ethers.js v6 para Sepolia
    evidence/
      hash.js                   # calcularHash(archivo) y metadatos JSON
      money.js                  # Manejo exacto de 6 decimales (BigInt)
      validation.js             # Validaciones de proyecto, hitos y evidencias
      index.js                  # Exportaciones públicas
    mocks/
      mock-adapter.js           # Adaptador Mock local con casos de prueba
    navigation/
      header.js                 # Encabezado y selector de billetera
    styles/
      hitofund.css              # Sistema visual Web3 compartido
tests/
  evidence/
    hash-and-metadata.test.mjs  # Pruebas unitarias de SHA-256, metadatos y dinero
  executor/
    executor-flow.test.mjs      # Pruebas de validaciones, permisos y flujo Mock
```

---

## 3. Funcionalidades y Firmas Utilizadas

### 3.1 Utilidades compartidas
- `calcularHash(archivo)` → `Promise<string>`: lee los bytes crudos del `File`/`Blob`/`ArrayBuffer`/`Uint8Array` y retorna `0x` + 64 caracteres hexadecimales (SHA-256).
- `calcularHashDetallado(archivo)` → `Promise<{ hash, hashSinPrefijo, tamanoBytes, vacio }>`: útil para advertir si un archivo tiene 0 bytes.
- `construirMetadatosProyecto(params)` y `generarMetadatosYHash(obj)`: construyen el JSON y calculan el SHA-256 de los bytes UTF-8 exactos (`jsonExacto`).

### 3.2 Interfaz `HitoFundAPI`
- `obtenerProyectos()`
- `obtenerProyecto(id)`
- `obtenerHitos(id)`
- `crearProyecto(datos)`
- `presentarEvidencia(id, indiceHito, enlace, hash)`
- `cancelarProyecto(id)`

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
4. Usar el selector de billetera en la barra superior para alternar entre `Ejecutor A`, `Ejecutor B`, `Verificador` o `Desconectada`.
5. Para restaurar los proyectos iniciales del Mock, pulsar **"Reiniciar datos demo"**.

### 6.2 Integración con el adaptador real (Módulo 02)
Cuando el Módulo 02 despliegue `HitoFundToken` y `HitoFund` en Sepolia:
1. Configurar `contratoDireccion` y `tokenDireccion` en `RealHitoFundAdapter` (`frontend/shared/blockchain/real-adapter.js`) e incluir `ethers.js v6`.
2. Cambiar el modo mediante `api.cambiarModo("real")`.
3. Las 4 pantallas del Módulo 04 funcionarán sin reescribir su lógica de negocio ni su interfaz.

---

## 7. Pruebas Ejecutadas y Resultados

Se ejecutaron 15 pruebas automatizadas con Node.js (`v22.16.0`, `node --test`) sobre `tests/evidence/hash-and-metadata.test.mjs` y `tests/executor/executor-flow.test.mjs`:

| Escenario | Resultado obtenido |
|---|---|
| Datos incompletos / dirección inválida / verificador = ejecutor | Aprobado (rechaza publicación) |
| Cero hitos / once hitos / suma incorrecta / fechas desordenadas | Aprobado (rechaza con mensaje específico) |
| Mismo archivo / archivo modificado / archivo vacío / entrada nula | Aprobado (hash idéntico / distinto / estándar vacío / error controlado) |
| Integridad de metadatos JSON y aritmética `BigInt` 6 decimales | Aprobado |
| Hito pendiente / rechazado / futuro / vencido / cuenta incorrecta | Aprobado |
| Transacción rechazada en Mock | Aprobado (lanza error, no muestra éxito) |
| Verificación HTTP local de los 4 HTML + CSS + JS | Aprobado (`200 OK` en todos los recursos) |

---

## 8. Limitaciones y Dependencias Pendientes

- **Módulo 02 (Token y Adaptador Blockchain):** pendiente la dirección desplegada de `HitoFund` y `HitoFundToken` en Sepolia y la carga global de `ethers.js v6` para habilitar `api.cambiarModo("real")`.
- **Módulo 03 (Inicio y Catálogo):** se incluyó una barra de navegación propia y estilos base en `frontend/shared/` para operación autónoma en Live Server; al integrar con `develop`, se unificará con los enlaces del catálogo público.
- **Módulo 05 (Verificador):** podrá importar directamente `calcularHash` desde `frontend/shared/evidence/hash.js`.

# Diagnóstico Inicial del Repositorio — Módulo 04 (Ejecutor)

> **Nota (16/12/2026):** este documento describe el estado anterior a la migración a la interfaz común. `hitofund-api.js`, `constants.js`, `mock-adapter.js` y `real-adapter.js` ya no existen; ver la sección 9 de `04-executor.md`.

**Rama actual:** `feature/04-executor` (creada a partir de `develop` / `main`)  
**Fecha de auditoría:** 2026-12-16  
**Documento de referencia:** `HitoFund_Distribucion_Detallada_Ilustrada copy.docx`  
**Avance inspeccionado:** `Modulo 1 Avance.zip` (`HitoFund.sol`, `HitoFundToken.sol`, `HitoFundTypes.sol`)

---

## 1. Estado actual del repositorio

Al momento de la auditoría, el directorio de trabajo contenía únicamente:

- `HitoFund_Distribucion_Detallada_Ilustrada copy.docx`: especificación funcional y técnica de los 5 módulos de HitoFund.
- `Modulo 1 Avance.zip`: contratos inteligentes del Módulo 01 (Estudiante 1):
  - `Avance/HitoFundTypes.sol` (83 líneas)
  - `Avance/HitoFund.sol` (418 líneas)
  - `Avance/HitoFundToken.sol` (49 líneas)

No existían aún en el repositorio las carpetas `frontend/`, `tests/`, `docs/`, ni el repositorio Git inicializado. Se inicializó Git con las ramas `main`, `develop` y `feature/04-executor`, trabajando exclusivamente sobre `feature/04-executor` sin modificar ni sobrescribir los archivos originales del Módulo 01.

---

## 2. Compatibilidad con Contratos Solidity (Módulo 01)

Del análisis directo de `HitoFundTypes.sol`, `HitoFundToken.sol` y `HitoFund.sol` se extraen las siguientes definiciones exactas:

### 2.1 Token (`HitoFundToken.sol`)
- Nombre: `HitoFund Peso`, símbolo: `htPEN`.
- Nota posterior a esta auditoría: el nombre cambió a `HitoFund Sol de Prueba` en `fix/02-nombre-token`; el símbolo y los decimales se mantienen.
- Decimales: `6` (`1 htPEN = 1_000_000` unidades mínimas).
- Todo manejo monetario en el frontend y adaptadores debe usar cadenas decimales o `BigInt` en unidades mínimas (6 decimales), nunca números de punto flotante (`Number`/`float`).

### 2.2 Enumeraciones (`HitoFundTypes.sol`)
- `Categoria`: `0 = Empresarial`, `1 = Universitario`, `2 = Independiente`, `3 = Social`.
- `EstadoProyecto`:
  - `0 = EsperandoVerificador`
  - `1 = Financiando`
  - `2 = EnEjecucion`
  - `3 = Completado`
  - `4 = Anulado`
  - `5 = Fallido`
  - `6 = Cancelado`
- `EstadoHito`:
  - `0 = Pendiente`
  - `1 = EnRevision`
  - `2 = Aprobado`
  - `3 = Rechazado`

### 2.3 Firmas relevantes para el Módulo 04 (`HitoFund.sol`)
- `crearProyecto(DatosProyecto calldata datos, string[] calldata entregables, uint256[] calldata montos, uint256[] calldata fechasLimite) external returns (uint256 id)`
  - `DatosProyecto`: `{ titulo, categoria, verificador, meta, fechaLimiteAceptacion, fechaLimiteFinanciacion, plazoRevision, metadatosURI, metadatosHash }`
  - Reglas contractuales verificadas:
    - `bytes(datos.titulo).length > 0`
    - `datos.verificador != address(0)` y `datos.verificador != msg.sender`
    - `datos.fechaLimiteAceptacion > block.timestamp`
    - `datos.fechaLimiteFinanciacion > datos.fechaLimiteAceptacion`
    - `datos.plazoRevision > 0`
    - `bytes(datos.metadatosURI).length > 0` y `datos.metadatosHash != bytes32(0)`
    - `1 <= montos.length <= 10`, longitudes iguales para `entregables`, `montos` y `fechasLimite`
    - `montos[i] > 0`, `bytes(entregables[i]).length > 0`
    - `fechasLimite[0] > datos.fechaLimiteFinanciacion` y `fechasLimite[i] > fechasLimite[i - 1]` (estrictamente creciente)
    - `sum(montos) == datos.meta`
- `presentarEvidencia(uint256 id, uint256 indiceHito, string calldata enlace, bytes32 hash) external`
  - Solo `ejecutor` (`msg.sender == proyectos[id].ejecutor`), estado `EnEjecucion`.
  - `indiceHito == p.hitoActual` (índice base 0).
  - `h.estado == Pendiente || h.estado == Rechazado`.
  - `block.timestamp <= h.fechaLimite`.
  - `bytes(enlace).length > 0` y `hash != bytes32(0)`.
- `obtenerProyecto(uint256 id) external view returns (Proyecto memory)`
- `obtenerHitos(uint256 id) external view returns (Hito[] memory)`
- `totalProyectos() external view returns (uint256)`
- `cancelar(uint256 id) external` (disponible para el ejecutor salvo cuando existe una revisión vigente en `EnEjecucion`).

---

## 3. Estado de Interfaces Compartidas y Dependencias Pendientes

| Componente | Estado actual | Estrategia en Módulo 04 |
|---|---|---|
| `frontend/shared/evidence/` (`calcularHash`) | No existía | **Implementado por Módulo 04** (Web Crypto API, SHA-256 `0x` + 64 hex, reutilizable por Módulo 05). |
| `frontend/shared/api/` (interfaz común) | No existía (Módulo 02/03 aún no integrados) | Se crea interfaz unificada `HitoFundAPI` compatible con el adaptador Mock y el adaptador real `ethers.js v6`. |
| `frontend/shared/mocks/` (adaptador Mock) | No existía | Se implementa adaptador Mock local con persistencia en `localStorage`, datos de prueba (incluyendo *Robot velocista* y *Sensores IoT*) y simulación de transacciones/confirmaciones. |
| `frontend/shared/blockchain/` (adaptador Sepolia) | Pendiente (Módulo 02) | Se deja punto de enlace desacoplado (`HitoFundRealAdapter` interface/stub) para conectar ABI + dirección desplegada sin reescribir pantallas. |
| `frontend/shared/wallet/` | Pendiente (Módulo 02) | Se provee selector/conector de billetera compatible (soporte Mock multi-cuenta para pruebas de roles + detección de `window.ethereum`/MetaMask). |
| `frontend/shared/styles/` y `navigation/` | Pendiente (Módulo 03) | Se definen estilos base Web3 (`hitofund.css`) y barra de navegación compartida limpia para que las pantallas funcionen de inmediato en Live Server. |

---

## 4. Discrepancias y Observaciones Detectadas

1. **Campos adicionales exigidos por `HitoFund.sol` respecto al resumen de UI:**
   - El contrato `DatosProyecto` requiere explícitamente `fechaLimiteAceptacion` (plazo para que el verificador acepte el encargo) y `plazoRevision` (segundos para que el verificador apruebe/rechace), además de `fechaLimiteFinanciacion`.
   - En `create-project.html` se incluirán estos campos con valores recomendados por defecto y validaciones estrictas (`ahora < fechaLimiteAceptacion < fechaLimiteFinanciacion < fechaHito1 < ...`), manteniendo total compatibilidad con el contrato real.
2. **Índices de hitos base 0 vs numeración visual:**
   - El contrato indexa `hitoActual` y `indiceHito` desde `0`, mientras que la UI muestra "Hito 1..N". El adaptador y las pantallas traducen limpiamente entre el índice `0`-based del contrato y el número de orden `1`-based en pantalla.
3. **Metadatos JSON y Google Drive:**
   - `crearProyecto` exige `metadatosURI` (enlace de Drive del JSON de descripción y criterios) y `metadatosHash` (`bytes32` SHA-256 de los bytes exactos UTF-8 del JSON). El flujo de creación generará el JSON canónico, calculará su SHA-256 exacto sin modificarlo después, permitirá descargarlo para subirlo a Drive y asociar el enlace antes de publicar.

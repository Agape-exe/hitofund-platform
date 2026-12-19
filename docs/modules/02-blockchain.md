# Módulo 02 · Interfaz común y modo simulación

Responsable: Estudiante 2 (token, MetaMask e integración blockchain).

Esta guía es para los Estudiantes 3, 4 y 5. Explica cómo usar desde sus pantallas la **interfaz común** de HitoFund. Hoy el modo activo es `mock`, que simula MetaMask y los contratos en el navegador. El **adaptador blockchain** incluye billetera, red, token y HitoFund desde los PR 6 y 8. Los contratos oficiales de Sepolia ya están configurados y se han comprobado las lecturas públicas (ver la [sección 9](#9-billetera-y-red-en-modo-blockchain)).

> **Cambios en archivos compartidos** (`frontend/shared/api/` y `frontend/shared/mocks/`):
> - `obtenerSaldoEth` y `obtenerTiempo` ahora lanzan `RED_INCORRECTA` fuera de Sepolia, **también en el mock**. Si una pantalla los usa, debe capturar ese error.
> - Códigos nuevos: `SIN_BILLETERA` y `SEPOLIA_NO_ANADIDA`. Cambió el texto de `NO_IMPLEMENTADO`.
> - El panel de simulación muestra "No disponible en otra red" en lugar de la hora cuando se simula otra red.

> **Una sola interfaz (16/12/2026).** Las pantallas del ejecutor (Estudiante 4) y su cabecera ya usan solo esta interfaz. Se borraron `frontend/shared/api/hitofund-api.js`, `frontend/shared/api/constants.js`, `frontend/shared/mocks/mock-adapter.js` y `frontend/shared/blockchain/real-adapter.js`: no los importen. `frontend/shared/evidence/validation.js` ahora compara los estados por nombre (`'EnEjecucion'`). Detalles en la [sección 10](#10-pantallas-que-usan-la-interfaz).

> **Contratos publicados.** `contracts/core/HitoFund.sol`, `contracts/core/HitoFundTypes.sol` y `contracts/token/HitoFundToken.sol` ya están en `develop`. Consulten la [lista de dependencias](#dependencias-de-los-contratos) y comparen los ABI al desplegar.

---

## 1. Cómo importar la interfaz

Las pantallas importan **siempre** desde `frontend/shared/api/index.js`. Nunca importen nada de `shared/mocks/` ni de `shared/blockchain/`.

```html
<!-- frontend/funder/index.html -->
<script type="module" src="./funder.js"></script>
```

```js
// frontend/funder/funder.js
import { api, aUnidades, formatearMonto, ETIQUETAS_ESTADO_PROYECTO } from '../shared/api/index.js';

const cuenta = await api.conectar();
const proyectos = await api.listarProyectos({ estado: 'Financiando' });
for (const p of proyectos) {
  console.log(p.titulo, ETIQUETAS_ESTADO_PROYECTO[p.estado], formatearMonto(p.recaudado), '/', formatearMonto(p.meta));
}
```

- Ábranlo con **Live Server**, con la carpeta raíz del repositorio abierta en VS Code. Los módulos ES no funcionan si el HTML se abre como archivo (`file://`).
- El modo (mock o blockchain) se elige en `frontend/config/modo.js`. Hoy es `'mock'`.
- En modo mock aparece un panel amarillo **MODO SIMULACIÓN** en la esquina inferior derecha. Para ocultarlo en una página: `<meta name="hitofund-panel" content="off">`.

### Ejemplos rápidos

**Aportar (Estudiante 3).** Primero se autoriza y después se deposita, igual que en el contrato:

```js
const monto = aUnidades(formulario.monto.value);     // "1500.5" → 1500500000n
try {
  await api.autorizarTokens(monto);                  // approve(HitoFund, monto)
  await api.depositar(idProyecto, monto, {
    alEnviar: (hash) => mostrar(`Enviada ${hash}…`), // mientras se confirma
  });
} catch (error) {
  mostrarError(error.mensaje);                       // texto amigable
  if (error.codigo === 'ALLOWANCE_INSUFICIENTE') { /* … */ }
}
```

**Presentar evidencia (Estudiante 4):**

```js
const p = await api.obtenerProyecto(id);
await api.presentarEvidencia(id, p.hitoActual, enlaceDrive, hashSha256); // hash: ver sección 4
```

**Revisar (Estudiante 5):**

```js
const p = await api.obtenerProyecto(id);
const hito = (await api.obtenerHitos(id))[p.hitoActual];
if (hito.estado === 'EnRevision') {
  await api.aprobarHito(id);                       // o api.rechazarHito(id, 'motivo')
}
```

**Refrescar la pantalla cuando algo cambia:**

```js
api.escuchar('cuenta', () => recargar());  // cambió la cuenta o se desconectó
api.escuchar('red', () => recargar());
api.escuchar('datos', () => recargar());   // se confirmó una transacción
```

---

## 2. Convenciones

| Dato | Tipo en JS | Ejemplo |
|---|---|---|
| Montos de token y ETH | `bigint` en unidades mínimas (htPEN = 6 decimales) | `2400000000n` = 2,400 htPEN |
| Fechas | `number`, segundos unix | `1800000000` |
| Plazos | `number`, segundos | `3 * 86400` |
| Ids, índices de hito, intentos | `number` | `2` |
| Direcciones | `string` en minúsculas | `'0x0000…c001'` |
| Hashes | `string` bytes32 en minúsculas | ver sección 4 |
| Enums | nombre del enum de Solidity | `'Financiando'`, `'EnRevision'`, `'Social'` |

- **Nunca usen punto flotante para montos.** Conviertan lo que escribe el usuario con `aUnidades('1500.5')` y muéstrenlo con `formatearMonto(monto)`. Si pasan un `number` como monto, la interfaz lanza `FORMATO_INVALIDO`.
- Para mostrar los enums en pantalla están `ETIQUETAS_ESTADO_PROYECTO`, `ETIQUETAS_ESTADO_HITO` y `ETIQUETAS_CATEGORIA`.
- Los índices de hito empiezan en 0. En pantalla, el hito de índice 0 es el "Hito 1".
- Comparen los plazos con `await api.obtenerTiempo()`, no con `Date.now()`. En el mock esa es la hora simulada; en blockchain será la hora del último bloque.
- Todas las funciones devuelven `Promise`, salvo `escuchar`. Cuando un parámetro `direccion` es opcional y se omite, se usa la cuenta conectada.
- Los estados **no cambian solos con el tiempo**, igual que en el contrato. Por ejemplo, cuando vence la financiación el proyecto sigue en `Financiando` hasta que alguien llama a `resolverFinanciacionVencida`. Las pantallas deben ofrecer ese botón.

Utilidades de `formato.js`:
- `aUnidades`, `formatearMonto`, `formatearEth`
- `acortarDireccion`, `mismaDireccion`, `normalizarDireccion`, `esDireccionValida`
- `esHashValido`, `normalizarHash`, `mismoHash`
- `formatearFecha`, `formatearDuracion`, `SEGUNDOS`

---

## 3. Funciones de la interfaz

La documentación completa, con tipos JSDoc, está en [`frontend/shared/api/interfaz.js`](../../frontend/shared/api/interfaz.js).

### Billetera y red

| Función | Devuelve | Respaldo |
|---|---|---|
| `conectar()` | dirección | `eth_requestAccounts` |
| `desconectar()` | — | Local: MetaMask no permite desconectar por código |
| `obtenerCuenta()` | dirección o `null` | `eth_accounts` |
| `obtenerRed()` | `{ chainId, nombre, esCorrecta }` | `eth_chainId` (Sepolia = 11155111) |
| `cambiarRed()` | — | `wallet_switchEthereumChain` |
| `obtenerTiempo()` | segundos (`RED_INCORRECTA` fuera de Sepolia) | `timestamp` del último bloque |
| `escuchar(tipo, fn)` | función para dejar de escuchar | `tipo`: `'cuenta'`, `'red'` o `'datos'` |

### Token htPEN

| Función | Devuelve | Respaldo |
|---|---|---|
| `obtenerSaldoEth(direccion?)` | `bigint` (wei; `RED_INCORRECTA` fuera de Sepolia) | `eth_getBalance` |
| `obtenerSaldoToken(direccion?)` | `bigint` | `balanceOf` |
| `obtenerAllowance(direccion?)` | `bigint` | `allowance(cuenta, HitoFund)` |
| `autorizarTokens(monto, opciones?)` | `ResultadoTx` | `approve(HitoFund, monto)`: **fija** el valor, no lo suma |
| `solicitarFaucet(opciones?)` | `ResultadoTx` | `faucet()`: 5,000 htPEN cada 24 h |
| `estadoFaucet(direccion?)` | `{ puedeUsar, proximo, cantidad }` | `puedeUsarFaucet`, `proximoFaucet`, `CANTIDAD_FAUCET` |

### Lecturas de HitoFund

| Función | Devuelve | Respaldo |
|---|---|---|
| `listarProyectos({ estado?, categoria? })` | `Proyecto[]` | `totalProyectos` + `obtenerProyecto(1..n)` |
| `misProyectos(direccion?)` | `{ comoEjecutor, comoVerificador, comoAportante }` | Derivado |
| `obtenerProyecto(id)` | `Proyecto` | `obtenerProyecto` |
| `obtenerHitos(id)` | `Hito[]` (con `indice`) | `obtenerHitos` |
| `obtenerRol(id, direccion?)` | `'ejecutor' \| 'verificador' \| 'aportante' \| 'visitante'` | Derivado de `ejecutor`, `verificador` y `aportes` |
| `obtenerAportes(id)` | `[{ direccion, monto, reembolsado }]` | `obtenerAportantes`, `aportes`, `reembolsado` |
| `reembolsoDisponible(id, direccion?)` | `bigint` | `reembolsoDisponible` |
| `hayVencimiento(id)` | `boolean` | `hayVencimiento` |
| `obtenerHistorial({ idProyecto?, cuenta? })` | `Evento[]` cronológicos | Eventos de HitoFund, más `Approval` y `FaucetUsado` |

El rol de una cuenta en un proyecto es **único**: el contrato impide que el ejecutor o el verificador aporten.

### Escrituras de HitoFund

Todas aceptan `{ alEnviar(hash) }` como último parámetro y devuelven `ResultadoTx`.

| Función | Quién | Respaldo |
|---|---|---|
| `crearProyecto(datos, hitos)` → `+ { id }` | cualquiera (queda como ejecutor) | `crearProyecto` |
| `aceptarVerificador(id)` | verificador | `aceptarVerificador` |
| `rechazarEncargo(id)` | verificador | `rechazarEncargo` |
| `resolverAceptacionVencida(id)` | cualquiera | `resolverAceptacionVencida` |
| `resolverFinanciacionVencida(id)` | cualquiera | `resolverFinanciacionVencida` |
| `depositar(id, monto)` | aportante (requiere allowance) | `depositar` |
| `presentarEvidencia(id, indiceHito, enlace, hash)` | ejecutor | `presentarEvidencia` |
| `aprobarHito(id)` | verificador, **sobre el hito actual** | `aprobarHito` |
| `rechazarHito(id, motivo)` | verificador, **sobre el hito actual** | `rechazarHito` |
| `cancelar(id)` | según el estado (ver contrato) | `cancelar` |
| `retirarReembolso(id)` → `+ { monto }` | aportante | `retirarReembolso` |

`crearProyecto` recibe los hitos como una lista de objetos y los separa en las tres listas que espera el contrato:

```js
await api.crearProyecto(
  { titulo, categoria: 'Universitario', verificador, meta: aUnidades('2400'),
    fechaLimiteAceptacion, fechaLimiteFinanciacion, plazoRevision: 3 * SEGUNDOS.dia,
    metadatosURI, metadatosHash },
  [{ entregable: 'Chasis', monto: aUnidades('800'), fechaLimite }, /* … */],
);
```

### Formatos

- **`Proyecto`** y **`Hito`**: copia campo por campo de los structs de `HitoFundTypes.sol`. Mientras un hito no tiene evidencia: `evidenciaURI = ''`, `evidenciaHash = HASH_CERO` y `fechaEnvio = 0`.
- **`ResultadoTx`**: `{ hash, simulado, bloque, timestamp, eventos, enlaceExplorador }`. En el mock, `hash` tiene la forma `mock-tx-000001`: **no es un hash real**. Además, `simulado` es `true` y `enlaceExplorador` es `null`.
- **`Evento`**: `{ contrato, nombre, idProyecto, datos, bloque, timestamp, hashTx }`. `datos` usa los nombres de los parámetros del evento en Solidity.
- **Errores**: siempre `HitoFundError`, con estos campos:
  - `codigo`: estable, para decidir en el código (`'SOLO_VERIFICADOR'`).
  - `mensaje`: texto amigable para la pantalla.
  - `origen`: `'contrato'`, `'billetera'`, `'red'`, `'validacion'` o `'adaptador'`.
  - `motivoContrato`: texto exacto del `require`, o `null`.
  - `detalle`: información adicional, por ejemplo la dirección de contrato pendiente y `frontend/config/contratos.js`.

  Los códigos del contrato están en `ERRORES_CONTRATO` (`contrato.js`). Los propios de la interfaz están en `ERRORES_PROPIOS` (`errores.js`): `BILLETERA_NO_CONECTADA`, `FIRMA_RECHAZADA`, `RED_INCORRECTA`, `SIN_BILLETERA`, `SEPOLIA_NO_ANADIDA`, `FORMATO_INVALIDO`, `NO_IMPLEMENTADO`, `MODO_SIMULACION` y `DESCONOCIDO`.

---

## 4. Formato del hash (Estudiantes 4 y 5)

El contrato guarda el hash de los metadatos y de cada evidencia en un `bytes32`. La interfaz exige exactamente este formato:

```
0x + 64 caracteres hexadecimales      → 66 caracteres en total
0x98dca74ca8709f30b038f0821a7f0563de8a39516ee39e14b2b7b92dcf7ad449
```

- Es el **SHA-256 de los bytes exactos del archivo**, tal como se publica en GitHub Gist (metadatos) o se sube a Drive (evidencias). No se calcula sobre su texto reformateado, sobre el nombre del archivo ni sobre el enlace.
- **Estudiante 4 (genera):** debe producirlo en minúsculas, con el prefijo `0x` y sin espacios. La interfaz acepta mayúsculas, pero las guarda en minúsculas. Un hash sin `0x`, más corto o más largo lanza `FORMATO_INVALIDO`. `HASH_CERO` (`0x000…0`) tiene formato válido, pero el contrato lo rechaza con `EVIDENCIA_HASH_VACIO` o `METADATOS_HASH_VACIO`.
- **Estudiante 5 (compara):** descarga el archivo desde `hito.evidenciaURI`, calcula su SHA-256 con el mismo método y lo compara con `hito.evidenciaHash` usando `mismoHash(a, b)`, que no distingue mayúsculas.
- Utilidades: `esHashValido(h)`, `normalizarHash(h)`, `mismoHash(a, b)` y la expresión `FORMATO_HASH`.

**Archivos para probar**, en `frontend/shared/mocks/archivos/`:

| Archivo | SHA-256 |
|---|---|
| `evidencias/robot-velocista-hito1.txt` (evidencia en revisión del Robot) | `0x98dca74ca8709f30b038f0821a7f0563de8a39516ee39e14b2b7b92dcf7ad449` |
| `evidencias/robot-velocista-hito1-alterado.txt` (copia con una cifra cambiada) | `0xdfc1a9d05fdc970f3317033080a3fab932ae610fca63be73393403d62d274b1a`: **no coincide** con el registrado |

Todos los archivos de ejemplo y sus hashes están en `ARCHIVOS` (`frontend/shared/mocks/datos-ejemplo.js`). La pantalla del verificador debe mostrar "coincide" con el original y "no coincide" con la copia alterada. Los enlaces se descargan directamente con Live Server.

> El archivo `.gitattributes` de esa carpeta impide que Git cambie los finales de línea. Sin él, en Windows el archivo descargado tendría otro SHA-256.

---

## 5. Modo simulación

### Panel

Desde el panel MODO SIMULACIÓN se puede:
- **Cambiar de cuenta**, como en MetaMask.
- **Conectar o desconectar.**
- **Adelantar el tiempo** (+1 h, +1 d, +7 d) para probar vencimientos.
- **Simular otra red**, para probar la pantalla de "red incorrecta".
- **Reiniciar los datos de ejemplo.**

Lo mismo está disponible desde el código en `api.simulacion`. En modo blockchain `api.simulacion` es `null`.

```js
if (api.simulacion) {
  await api.simulacion.cambiarCuenta(cuenta);
  await api.simulacion.adelantarTiempo(3 * SEGUNDOS.dia);
  api.simulacion.rechazarSiguienteFirma();  // la próxima transacción falla con FIRMA_RECHAZADA
}
```

### Comportamiento

- **Persistencia.** Los datos se guardan en `localStorage` (clave `hitofund:mock`) y se comparten entre todas las pantallas y pestañas.
- **Versión de los datos.** Se guarda una versión (`VERSION_DATOS`). Si cambia, o si los datos están dañados, el mock se reinicia solo.
- **Fechas relativas.** Al reiniciar, los datos de ejemplo se calculan **relativos a la hora del reinicio**, así que nunca nacen vencidos.
- **Gas.** El ETH simulado (0.5 por cuenta) no se descuenta.
- **Latencia.** Cada transacción tarda unos 400 ms, para que se vea el estado "pendiente".

### Cuentas simuladas

Las direcciones son visiblemente ficticias.

| Cuenta | Dirección | htPEN inicial |
|---|---|---|
| Ejecutor 1 | `0x…a001` | 0 |
| Ejecutor 2 | `0x…a002` | 0 |
| Verificador 1 | `0x…b001` | 0 |
| Verificador 2 | `0x…b002` | 0 |
| Financiador A | `0x…c001` | 10,000 |
| Financiador B | `0x…c002` | 10,000 |
| Financiador C | `0x…c003` | 10,000 |
| Visitante | `0x…d001` | 0 (puede usar el faucet) |

### Proyectos de ejemplo: qué puede probar cada estudiante sin depender de otro

| Id | Proyecto | Categoría | Estado | Ejecutor / Verificador | Para probar |
|---|---|---|---|---|---|
| 1 | Sensores IoT agroindustriales | Empresarial | Financiando: 3,500 / 9,000 (hitos 3,000 · 4,000 · 2,000) | E1 / V1 | Est. 3: aportar (A, B o C), allowance, meta, financiación vencida (+14 d) |
| 2 | Robot velocista | Universitario | En ejecución: hito 1 en revisión (hitos 800 · 1,000 · 600; aportes A 1,500 y B 900) | E1 / V1 | Est. 5: aprobar o rechazar, verificar el hash, revisión vencida (+3 d) |
| 3 | Biblioteca comunitaria itinerante | Social | Esperando verificador | E2 / **V1** | Est. 5: aceptar o rechazar el encargo, aceptación vencida (+5 d) |
| 4 | Documental de música andina | Independiente | Cancelado tras pagar el hito 1: saldo de 3,000 | E2 / V2 | Est. 3: retirar reembolso (A: 1,875 · C: 1,125) |
| 5 | App de tutorías entre pares | Universitario | Completado (hito 2 con un rechazo y un reenvío) | E2 / V2 | Historial completo, vista de proyecto terminado |
| 6 | Huerto urbano hidropónico | Empresarial | En ejecución: hito 2 rechazado, se puede reenviar | **E1** / V2 | Est. 4: presentar evidencia, hito vencido (+7 d) |

Caso pedido del Robot: si Verificador 1 aprueba el hito 1 y luego Ejecutor 1 cancela, los reembolsos son **1,000 htPEN** para A y **600 htPEN** para B.

---

## 6. Cambiar de modo

En `frontend/config/modo.js`:

```js
export const MODO = 'mock';        // desarrollo
// export const MODO = 'blockchain'; // MetaMask, token y HitoFund en Sepolia
```

Las direcciones oficiales se encuentran en `frontend/config/contratos.js`, con `bloqueDespliegue = 12369819` (ver el [registro de despliegue](02-despliegue.md#9-despliegue-oficial-y-comprobaciones)). Para probar con MetaMask, cambiar localmente el modo a `blockchain` y volver a `mock` al terminar. Si se proporciona una configuración con direcciones vacías, las operaciones que las requieran fallan con `NO_IMPLEMENTADO` y un detalle que identifica la dirección faltante, aunque no haya una cuenta conectada.

---

## 7. Pruebas

1. Abre `tests/blockchain/index.html` con Live Server.
2. La página ejecuta las pruebas sola y muestra cuántas pasaron.
3. Abre también `tests/blockchain/billetera.html`: prueba la billetera y la red con un proveedor simulado, sin MetaMask. Necesita internet para cargar ethers.

Las pruebas del mock usan simulaciones en memoria con reloj fijo. Las pruebas de billetera y contratos usan configuraciones propias, incluidas las direcciones vacías para los casos `NO_IMPLEMENTADO`.

Las pruebas cubren:
- los datos de ejemplo;
- los hashes reales de los archivos y la copia alterada;
- billetera y red;
- el token;
- el formato de los datos;
- el flujo completo;
- los permisos;
- cada validación del contrato y su orden;
- los cuatro vencimientos, con los casos límite;
- los reembolsos proporcionales, incluido el residuo de redondeo;
- la persistencia y el reinicio;
- los errores del modo blockchain cuando faltan las direcciones de los contratos.

Desde la raíz del repositorio, ejecutar `node --test` para las suites de Node, incluida `tests/blockchain/blockchain-adapter.test.mjs`, que usa proveedores y ethers simulados.

---

## 8. Comportamiento del contrato reflejado en el mock

El mock reproduce el contrato tal como está, incluidos estos casos, que las pantallas deben tener en cuenta:

1. **Los vencimientos de hito o de revisión se resuelven con `cancelar()`.** Solo existen `resolverAceptacionVencida` y `resolverFinanciacionVencida`. Cuando vence un hito o su revisión:
   - el verificador o un aportante pueden cancelar solo si `hayVencimiento` es `true`;
   - el ejecutor puede cancelar siempre, salvo durante una revisión vigente.
2. **Una revisión que vence sin respuesta solo se resuelve cancelando.** Si el verificador no decide dentro de `plazoRevision`:
   - ya no puede aprobar ni rechazar (`PLAZO_REVISION_VENCIDO`, cubierto por una prueba);
   - el ejecutor tampoco puede reenviar, porque el hito sigue `EnRevision`;
   - no hay aprobación automática.

   La salida es cancelar y reembolsar.
3. **El reembolso es proporcional, salvo para el último en retirar**, que recibe además el residuo del redondeo. Por eso `reembolsoDisponible` puede cambiar en una unidad mínima según el orden en que retiren los aportantes. Ejemplo probado: 22 + 22 + 23 = 67.
4. **El siguiente hito puede nacer vencido.** Si la revisión de un hito termina después de la fecha límite del siguiente, al aprobarlo el siguiente ya está vencido y el ejecutor no puede presentar evidencia (`PLAZO_HITO_VENCIDO`). Solo queda cancelar. El contrato exige fechas de hito crecientes, pero no deja margen para la revisión. Está cubierto por una prueba.

Otras decisiones de este módulo:

- **Proyecto adicional.** Se añadió un sexto proyecto de ejemplo (Huerto, id 6) además de los pedidos, para que el Estudiante 4 tenga un hito que pueda presentar sin depender de la pantalla del verificador.
- **Formato de los metadatos.** El JSON de metadatos (`frontend/shared/mocks/archivos/metadatos/*.json`) usa los campos `titulo`, `descripcion` y `hitos[{ entregable, criterio }]`. La pantalla de crear proyecto del Estudiante 4 genera otro formato (`hitofund-metadata-v1`, con `hitos[].criterioAceptacion`); falta unificarlo (ver la [sección 10](#10-pantallas-que-usan-la-interfaz)).
- **`spender` en `Approval`.** En el historial del mock, el evento `Approval` muestra `spender: 'HitoFund'` en lugar de una dirección. Así no se presenta ninguna dirección de contrato como real.
- **`Transfer` no se registra.** El historial no incluye los `Transfer` del ERC-20.
- **Lecturas con la red equivocada.** Con otra red se bloquean las escrituras, `obtenerSaldoEth` y `obtenerTiempo`. Las demás lecturas del mock siguen funcionando. Las lecturas de contratos en modo blockchain pueden usar el RPC público de Sepolia configurado, aun con MetaMask en otra red.

---

## 9. Billetera y red en modo blockchain

El adaptador implementa las funciones de billetera y red (`conectar`, `desconectar`, `obtenerCuenta`, `obtenerRed`, `cambiarRed`, `obtenerSaldoEth`, `obtenerTiempo` y `escuchar`) y las operaciones de token y HitoFund mediante ethers.js. La configuración central incluye los ABI mínimos, el RPC de lectura y las direcciones oficiales verificadas de Sepolia.

- HitoFund: `0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572` (bloque 12369853).
- HitoFundToken: `0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f` (bloque 12369819).

- **ethers.js 6.15.0** se carga desde jsDelivr cuando se necesita acceso a la cadena; el modo mock no depende del CDN.
- **Sin MetaMask:** `obtenerCuenta` devuelve `null`, `escuchar` no recibe avisos de MetaMask, y conectar, cambiar o consultar la red, consultar ETH y obtener la hora fallan con `SIN_BILLETERA`. Las operaciones de contrato comprueban primero sus direcciones. Una vez configuradas, las lecturas públicas y las que reciben una dirección explícita pueden usar el RPC público. Las lecturas que necesitan la cuenta implícita fallan con `SIN_BILLETERA` si falta MetaMask y con `BILLETERA_NO_CONECTADA` si existe pero no hay cuenta conectada. `obtenerRol` devuelve `visitante` si no hay cuenta y HitoFund está configurado.
- **Cambiar de red:** `wallet_switchEthereumChain` con `0xaa36a7`. Si MetaMask no tiene Sepolia, se lanza `SEPOLIA_NO_ANADIDA`; la app no la añade.
- **Firma rechazada:** `FIRMA_RECHAZADA`.
- **Desconectar** olvida la cuenta en esta app (clave `hitofund:billetera-desconectada` en `localStorage`). MetaMask sigue autorizando el sitio hasta que se quite desde la extensión.
- **`escuchar('datos')`** avisa tras una transacción confirmada por el adaptador. Falta probarlo en Sepolia.
- **Verificación de contratos.** Las lecturas y escrituras de saldo, estado del faucet y faucet validan el código del token en Sepolia, sus 6 decimales y su símbolo `htPEN`. Las operaciones de HitoFund, allowance y autorización comprueban además el código de HitoFund y que `HitoFund.token()` coincida con el token configurado. Se reutilizan las verificaciones exitosas para el mismo proveedor y direcciones, incluso entre operaciones concurrentes. Si fallan, se vuelven a comprobar en un intento posterior.
- **Eventos de transacciones.** Se aceptan los eventos cuya dirección emisora coincide con el contrato que ejecutó la operación. Si una creación se confirma sin un evento `ProyectoCreado` válido, el adaptador lanza un error con el hash de la transacción. Debe verificarse su recibo en Etherscan antes de volver a publicar.
- `obtenerEstadoTransaccion(hashTx)` consulta por hash el recibo o estado de una transacción, sin solicitar firma; se añadió para recuperar el estado de publicación del ejecutor.
- La app nunca pide claves privadas ni frases de recuperación.

Página de prueba: `frontend/wallet/index.html` (con Live Server). Usa siempre el adaptador blockchain, sin cambiar `modo.js`.

**Lecturas públicas verificadas el 19/12/2026.** En el navegador, sin MetaMask, se puede usar la consola de una página servida desde la raíz del repositorio para repetir la comprobación de solo lectura:

```js
const { api, crearApi } = await import('/frontend/shared/api/index.js');
const lectura = crearApi('blockchain');
console.log(api.modo, await lectura.obtenerCuenta());
console.log(await lectura.listarProyectos());
console.log(await lectura.obtenerHistorial());
```

Se obtuvo `mock` y `null`, seguidos de dos listas vacías (`[]`). El historial se consultó desde el bloque de despliegue del token. No se enviaron transacciones. El [registro de despliegue](02-despliegue.md#9-despliegue-oficial-y-comprobaciones) incluye los resultados de todas las suites y lecturas de red.

---

## 10. Pantallas que usan la interfaz

| Módulo | Pantallas | Desde |
|---|---|---|
| 04 · Ejecutor (Estudiante 4) | `frontend/executor/` (panel, crear proyecto, detalle, evidencia) y `frontend/shared/navigation/header.js` | 16/12/2026 |

La migración del módulo 04 no agregó funciones a la interfaz ni cambió las reglas del contrato simulado. Lo que la interfaz no entrega tal cual se resolvió dentro del módulo, en `frontend/executor/js/interfaz-ejecutor.js`:
- clases CSS por estado y texto del rol;
- proyecto con sus hitos (`obtenerProyecto` + `obtenerHitos`);
- historial de la pantalla a partir de `obtenerHistorial({ idProyecto })`;
- descripción, nombres y criterios: del JSON de metadatos, solo si su SHA-256 coincide con `metadatosHash`. Primero se usa una copia local guardada al crear el proyecto (por hash, en `localStorage`, clave `hitofund:ejecutor:metadatos`) y después `metadatosURI`.

El detalle está en la sección 9 de `docs/modules/04-executor.md`.

**Publicación de los metadatos (decisión informada por el Estudiante 5).** La copia local solo existe en el navegador donde se creó el proyecto. Para que las demás cuentas y equipos puedan acceder al mismo archivo, se acordó publicar los metadatos en GitHub Gist:

1. Descargar `hitofund-metadata.json` desde la pantalla de crear proyecto.
2. Publicar el archivo descargado directamente, sin abrirlo ni editarlo, para conservar los bytes exactos del SHA-256 generado:

   ```bash
   gh gist create hitofund-metadata.json
   ```

3. Copiar la URL **Raw** del archivo (`https://gist.githubusercontent.com/...`) y registrarla en `metadatosURI` al crear el proyecto en el contrato.

Usar únicamente datos ficticios en los metadatos. Las evidencias de los hitos siguen publicándose en Google Drive.

La lectura de los criterios desde un Gist real se observó en la prueba manual del 19/12/2026. La comprobación independiente del SHA-256 de los metadatos sigue pendiente. Las pruebas anteriores de Drive del 16/12/2026, con un identificador inexistente, devolvieron HTML del visor o bloqueos por CORS. No se probó un archivo público real de Drive en aquellas consultas. Véase el [registro de pruebas reales](02-pruebas-sepolia.md).

**Pendientes del equipo:**
1. **Lectura de metadatos en la interfaz.** El Estudiante 5 también la necesitará; hoy vive en el módulo 04.
2. **Formato único de metadatos** (`criterio` frente a `criterioAceptacion`).
3. **Enlace al explorador.** `Evento` no trae enlace y no hay una constante con la URL de Etherscan; el módulo 04 lo arma solo en modo blockchain.

---

## 11. Prueba manual en Sepolia con MetaMask

Preparación: abrir la raíz del repositorio en Live Server y cambiar temporalmente `MODO` a `'blockchain'` en la copia local. Preparar cuatro cuentas distintas de MetaMask (ejecutor E, verificador V, financiadores A y B). Activar las redes de prueba y elegir Sepolia. Cada cuenta necesita SepoliaETH para pagar el gas, que se puede obtener usando uno de los [faucets de Sepolia](https://ethereum.org/developers/docs/networks/#sepolia). En `frontend/wallet/index.html`, conectar cada cuenta y comprobar la dirección, la red y el saldo ETH.

En cada cambio de rol elegir la cuenta correspondiente en MetaMask y verificar que la cabecera de la aplicación muestra su dirección. Confirmar cada transacción desde esa cuenta y esperar el resultado antes de continuar. Las direcciones de contrato ya se han configurado.

| Paso y cuenta | Pantalla (ruta desde la raíz) | Acción y resultado esperado |
|---|---|---|
| 1 · E | `frontend/executor/create-project.html` | Crear un proyecto ficticio con V como verificador, meta de 100 htPEN y dos hitos de 40 y 60 htPEN. Fijar plazos futuros y crecientes con margen para revisión. Generar y descargar los metadatos JSON, publicar el archivo exacto en Gist y pegar su URL Raw según la sección 10. Confirmar la creación y anotar el ID N. Estado `EsperandoVerificador`. |
| 2 · V | `frontend/verifier/index.html` → `assigned-project.html?id=N` | Aceptar el encargo y confirmar. Estado `Financiando`. |
| 3 · A y B | `frontend/catalog/index.html` → detalle → `frontend/funder/contribute.html?id=N` | En cada cuenta, pulsar **Pedir htPEN de prueba** si el faucet está disponible. Comprobar el saldo en la misma pantalla (5 000 htPEN adicionales tras confirmar; espera 24 h). A aporta 40 y B aporta 60, confirmando la autorización `approve` si hace falta y el depósito `depositar`. Al completar la meta el estado pasa a `EnEjecucion`. |
| 4 · E | `frontend/executor/index.html` → detalle → `evidence.html?id=N&hito=0` | Elegir un archivo de evidencia ficticio, calcular su SHA-256 y registrar el enlace compartido de Drive del mismo archivo. Confirmar. El hito queda `EnRevision`. |
| 5 · V | `frontend/verifier/review.html?id=N` | Descargar y seleccionar el archivo original, comprobar que coincide el hash, revisar el criterio y confirmar la aprobación. El ejecutor recibe 40 htPEN y se habilita el segundo hito. |
| 6 · E y V | `frontend/executor/evidence.html?id=N&hito=1` y `frontend/verifier/review.html?id=N` | Presentar y aprobar la segunda evidencia. Para probar iteraciones, V puede rechazar primero con un motivo, E reenviar otra evidencia y V aprobarla dentro de los plazos. El proyecto acaba `Completado`, con 100 htPEN pagados a E. |
| 7 · Todos | `frontend/catalog/project-detail.html?id=N`, `frontend/executor/project-detail.html?id=N`, `frontend/funder/index.html`, `frontend/verifier/history.html` | Comprobar los estados, los dos aportes y pagos, el historial por rol y los comprobantes en Etherscan. Confirmar los saldos htPEN en MetaMask importando el token oficial de 6 decimales. |

Opcionalmente, crear un segundo proyecto para probar cancelaciones y reembolsos: el ejecutor puede cancelar desde su detalle cuando el contrato lo permite; los aportantes pueden cancelar tras un vencimiento desde Mis aportes. En caso de financiación vencida, el detalle público permite cerrarla y, cuando hay saldo disponible, los financiadores pueden retirar su reembolso desde Mis aportes o el detalle público. El rechazo del encargo y el cierre de aceptación vencida están en el detalle del verificador.

**Acciones sin pantalla propia:** el faucet de SepoliaETH es externo; el faucet htPEN solo tiene botón en el formulario de aporte. El saldo htPEN se muestra también en la cabecera de la aplicación y en Mis aportes. `frontend/wallet/index.html` muestra ETH y red. El `mint` administrativo y la gestión de propiedad del token carecen de controles en el frontend. El verificador puede cancelar por vencimiento según el contrato, pero su pantalla de revisión solo informa de esa posibilidad y carece de botón para cancelar.

Al terminar, devolver `frontend/config/modo.js` a `export const MODO = 'mock';`. El 19/12/2026 se ejecutaron con MetaMask los flujos de financiación, rechazo y reenvío de evidencia, aprobación de hitos, finalización, cancelación por el ejecutor y reembolso. Los resultados y la cobertura pendiente se documentan en el [registro de pruebas reales](02-pruebas-sepolia.md).

---

## Dependencias de los contratos

Si alguno de estos elementos cambia, revisar **`frontend/shared/api/contrato.js`**, **`frontend/shared/mocks/motor-contrato.js`**, **`frontend/config/contratos.js`** y **`frontend/shared/blockchain/adaptador-blockchain.js`** para mantener las reglas, ABI y conversiones compatibles con Solidity.

### HitoFund.sol: funciones

```solidity
constructor(address direccionToken)
uint256 public constant MAX_HITOS = 10;
IERC20 public immutable token;
uint256 public totalProyectos;                                  // ids desde 1
mapping(uint256 => mapping(address => uint256)) public aportes;
mapping(uint256 => mapping(address => bool)) public reembolsado;

function crearProyecto(DatosProyecto calldata datos, string[] calldata entregables,
                       uint256[] calldata montos, uint256[] calldata fechasLimite) external returns (uint256 id)
function aceptarVerificador(uint256 id) external
function rechazarEncargo(uint256 id) external
function resolverAceptacionVencida(uint256 id) external
function depositar(uint256 id, uint256 monto) external
function resolverFinanciacionVencida(uint256 id) external
function presentarEvidencia(uint256 id, uint256 indiceHito, string calldata enlace, bytes32 hash) external
function aprobarHito(uint256 id) external
function rechazarHito(uint256 id, string calldata motivo) external
function cancelar(uint256 id) external
function retirarReembolso(uint256 id) external
function obtenerProyecto(uint256 id) external view returns (Proyecto memory)
function obtenerHitos(uint256 id) external view returns (Hito[] memory)
function obtenerHito(uint256 id, uint256 indiceHito) external view returns (Hito memory)
function obtenerAportantes(uint256 id) external view returns (address[] memory)
function reembolsoDisponible(uint256 id, address cuenta) external view returns (uint256)
function hayVencimiento(uint256 id) external view returns (bool)
```

Reglas de las que depende el mock:
- **Orden de los modificadores:** `existe` → `soloEjecutor` o `soloVerificador` → `enEstado`.
- **Plazos inclusivos:** `<=` en aceptar, depositar, presentar, aprobar y rechazar.
- **Plazos estrictos:** `>` en los dos `resolver…` y en `_hayVencimiento`.
- **Faucet:** se puede volver a usar cuando `>=` 24 h.
- **Fechas al crear:**
  - aceptación `>` ahora;
  - financiación `>` aceptación;
  - primer hito `>` financiación;
  - cada hito `>` el anterior.
- **Reembolso:** `aporte × saldoReembolsable / recaudado`, truncado. El último en retirar recibe el resto.

### HitoFundTypes.sol: enums y structs

```solidity
enum Categoria { Empresarial, Universitario, Independiente, Social }
enum EstadoProyecto { EsperandoVerificador, Financiando, EnEjecucion, Completado, Anulado, Fallido, Cancelado }
enum EstadoHito { Pendiente, EnRevision, Aprobado, Rechazado }

struct Proyecto { uint256 id; address ejecutor; address verificador; string titulo; Categoria categoria;
  uint256 meta; uint256 recaudado; uint256 pagado; uint256 fechaLimiteAceptacion; uint256 fechaLimiteFinanciacion;
  uint256 plazoRevision; string metadatosURI; bytes32 metadatosHash; EstadoProyecto estado; uint256 hitoActual;
  uint256 cantidadHitos; uint256 saldoReembolsable; uint256 totalReembolsado; uint256 creadoEn; }

struct DatosProyecto { string titulo; Categoria categoria; address verificador; uint256 meta;
  uint256 fechaLimiteAceptacion; uint256 fechaLimiteFinanciacion; uint256 plazoRevision;
  string metadatosURI; bytes32 metadatosHash; }

struct Hito { string entregable; uint256 monto; uint256 fechaLimite; EstadoHito estado; string evidenciaURI;
  bytes32 evidenciaHash; uint256 fechaEnvio; string motivoRechazo; uint256 intentos; }
```

### HitoFundToken.sol

```solidity
ERC20("HitoFund Sol de Prueba", "htPEN"), decimals() = 6, Ownable
uint256 public constant CANTIDAD_FAUCET = 5_000 * 10 ** 6;
uint256 public constant ESPERA_FAUCET = 24 hours;
mapping(address => uint256) public ultimoFaucet;
function faucet() external
function mint(address to, uint256 monto) external onlyOwner      // no se usa en la interfaz
function puedeUsarFaucet(address cuenta) public view returns (bool)
function proximoFaucet(address cuenta) external view returns (uint256)
event FaucetUsado(address indexed cuenta, uint256 monto);
// ERC-20 estándar: balanceOf, allowance, approve, Approval, Transfer
```

### Eventos de HitoFund

```solidity
event ProyectoCreado(uint256 indexed id, address indexed ejecutor, address indexed verificador, uint256 meta, Categoria categoria);
event EncargoAceptado(uint256 indexed id, address indexed verificador);
event EncargoRechazado(uint256 indexed id, address indexed verificador);
event ProyectoAnulado(uint256 indexed id, address indexed por);
event AporteRealizado(uint256 indexed id, address indexed aportante, uint256 monto, uint256 recaudado);
event FinanciacionCompletada(uint256 indexed id, uint256 recaudado);
event FinanciacionFallida(uint256 indexed id, uint256 recaudado);
event EvidenciaPresentada(uint256 indexed id, uint256 indexed indiceHito, string enlace, bytes32 hash, uint256 intento);
event HitoAprobado(uint256 indexed id, uint256 indexed indiceHito, uint256 monto, address ejecutor);
event HitoRechazado(uint256 indexed id, uint256 indexed indiceHito, string motivo);
event ProyectoCompletado(uint256 indexed id, uint256 pagado);
event ProyectoCancelado(uint256 indexed id, address indexed por, uint256 saldoReembolsable);
event ReembolsoRetirado(uint256 indexed id, address indexed aportante, uint256 monto);
```

### Errores (texto exacto del `require` → código de la interfaz)

| `require` | Código |
|---|---|
| Proyecto inexistente | `PROYECTO_INEXISTENTE` |
| Solo el ejecutor | `SOLO_EJECUTOR` |
| Solo el verificador designado | `SOLO_VERIFICADOR` |
| Accion no permitida en el estado actual | `ESTADO_NO_PERMITIDO` |
| Hito inexistente | `HITO_INEXISTENTE` |
| Token invalido | `TOKEN_INVALIDO` |
| Titulo vacio | `TITULO_VACIO` |
| Verificador invalido | `VERIFICADOR_INVALIDO` |
| El verificador no puede ser el ejecutor | `VERIFICADOR_ES_EJECUTOR` |
| La aceptacion debe vencer en el futuro | `ACEPTACION_NO_FUTURA` |
| Financiacion debe vencer despues de la aceptacion | `FINANCIACION_ANTES_DE_ACEPTACION` |
| Plazo de revision invalido | `PLAZO_REVISION_INVALIDO` |
| Enlace de metadatos vacio | `METADATOS_URI_VACIO` |
| Hash de metadatos vacio | `METADATOS_HASH_VACIO` |
| Debe tener entre 1 y 10 hitos | `CANTIDAD_HITOS_INVALIDA` |
| Listas de hitos de distinto tamanio | `LISTAS_HITOS_DISTINTAS` |
| Monto de hito debe ser positivo | `MONTO_HITO_NO_POSITIVO` |
| Entregable vacio | `ENTREGABLE_VACIO` |
| Fechas de hitos fuera de orden | `FECHAS_HITOS_DESORDENADAS` |
| La suma de los hitos debe ser igual a la meta | `SUMA_HITOS_DISTINTA_META` |
| Plazo de aceptacion vencido | `PLAZO_ACEPTACION_VENCIDO` |
| El plazo de aceptacion sigue vigente | `PLAZO_ACEPTACION_VIGENTE` |
| Plazo de financiacion vencido | `PLAZO_FINANCIACION_VENCIDO` |
| El ejecutor y el verificador no pueden aportar | `EJECUTOR_O_VERIFICADOR_NO_APORTAN` |
| El monto debe ser positivo | `MONTO_NO_POSITIVO` |
| El aporte supera lo que falta para la meta | `APORTE_SUPERA_META` |
| Saldo de token insuficiente | `SALDO_INSUFICIENTE` |
| Primero aprueba (approve) el monto | `ALLOWANCE_INSUFICIENTE` |
| La financiacion sigue vigente | `FINANCIACION_VIGENTE` |
| Solo se puede presentar el hito actual | `HITO_NO_ACTUAL` |
| El hito ya esta en revision o aprobado | `HITO_YA_EN_REVISION_O_APROBADO` |
| Plazo del hito vencido | `PLAZO_HITO_VENCIDO` |
| Enlace de evidencia vacio | `EVIDENCIA_URI_VACIA` |
| Hash de evidencia vacio | `EVIDENCIA_HASH_VACIO` |
| El hito actual no esta en revision | `HITO_NO_EN_REVISION` |
| Plazo de revision vencido | `PLAZO_REVISION_VENCIDO` |
| El motivo es obligatorio | `MOTIVO_OBLIGATORIO` |
| Solo el ejecutor puede cancelar durante la financiacion | `SOLO_EJECUTOR_EN_FINANCIACION` |
| Revision vigente: no se puede cancelar | `REVISION_VIGENTE` |
| Sin permiso para cancelar | `SIN_PERMISO_CANCELAR` |
| No hay causal de cancelacion | `SIN_CAUSAL_CANCELACION` |
| El proyecto no se puede cancelar en este estado | `NO_CANCELABLE` |
| No hay reembolsos en este estado | `SIN_REEMBOLSOS` |
| No aportaste a este proyecto | `NO_APORTASTE` |
| Ya retiraste tu reembolso | `YA_REEMBOLSADO` |
| Espera 24 horas entre usos del faucet (token) | `FAUCET_EN_ESPERA` |

Hay errores que el contrato no produce con un texto. Una categoría fuera de rango o un `bytes32` mal formado los rechaza la validación del adaptador o el ABI. Los errores personalizados de OpenZeppelin v5 (`ERC20InsufficientBalance`, `ERC20InsufficientAllowance`, `OwnableUnauthorizedAccount`, `ReentrancyGuardReentrantCall`) requieren verificar su traducción en ejecución. El adaptador traduce los motivos conocidos del contrato y otros errores pueden aparecer como `DESCONOCIDO`.

---

## Archivos del módulo

```
frontend/config/modo.js                    selector de modo
frontend/config/contratos.js               configuración de Sepolia y ABI mínimos
frontend/shared/api/index.js               punto de entrada (importar desde aquí)
frontend/shared/api/interfaz.js            interfaz documentada (JSDoc)
frontend/shared/api/contrato.js            todo lo que depende del contrato
frontend/shared/api/errores.js             HitoFundError y códigos
frontend/shared/api/formato.js             montos, direcciones, hashes y fechas
frontend/shared/mocks/motor-contrato.js    simulación de HitoFund y htPEN (depende del contrato)
frontend/shared/mocks/adaptador-mock.js    implementación mock de la interfaz
frontend/shared/mocks/datos-ejemplo.js     cuentas, proyectos y archivos de ejemplo
frontend/shared/mocks/almacenamiento.js    localStorage con bigint y versión
frontend/shared/mocks/panel-simulacion.js  panel del modo simulación
frontend/shared/mocks/archivos/            evidencias y metadatos ficticios
frontend/shared/blockchain/adaptador-blockchain.js  billetera, red, token y HitoFund
frontend/shared/blockchain/ethers.js       carga de ethers 6.15.0 desde CDN
frontend/shared/wallet/billetera.js        detección de MetaMask y sus errores
frontend/wallet/                           página de prueba de billetera
tests/blockchain/                          pruebas en el navegador
```

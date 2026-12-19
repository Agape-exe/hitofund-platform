# Módulo 03 · Catálogo público y financiador

Rama: `feature/03-catalog-funder` · HTML + CSS + JavaScript, ejecutado con Live Server.

## Qué hace

Es la parte de HitoFund que usa quien quiere **financiar** proyectos:

| Pantalla | Archivo | Para qué sirve |
|---|---|---|
| Inicio | `frontend/index.html` | Portada, cifras de la plataforma y accesos a cada rol. |
| Catálogo | `frontend/catalog/index.html` | Lista de proyectos ya aceptados, con filtros por categoría, estado y título. No pide billetera. |
| Detalle | `frontend/catalog/project-detail.html?id=N` | Meta, avance, saldo custodiado, hitos con plazos y pagos, evidencias, aportes y movimientos. |
| Mis aportes | `frontend/funder/index.html` | Proyectos que financió la cuenta conectada, saldo por recuperar e historial de transacciones. |
| Aportar | `frontend/funder/contribute.html?id=N` | Formulario de aporte en dos pasos (approve + depositar) y faucet de tokens de prueba. |

Solo se listan en el catálogo los proyectos que ya pasaron la aceptación del verificador
(`Financiando`, `EnEjecucion`, `Completado`, `Fallido`, `Cancelado`). Los que están
`EsperandoVerificador` o `Anulado` no se muestran.

## Archivos propios

```
frontend/index.html
frontend/catalog/        index.html, project-detail.html, js/{catalogo,detalle,inicio,comun}.js
frontend/funder/         index.html, contribute.html, js/{mis-aportes,aportar,validacion-aporte}.js
frontend/shared/styles/financiador.css
frontend/shared/navigation/nav-financiador.js
tests/funder/funder-flow.test.mjs
docs/modules/03-funder.md
```

### Único cambio en un archivo compartido

`frontend/shared/navigation/header.js` ahora acepta dos opciones nuevas, `marca` y `nav`, para que
cada módulo ponga su propio menú. **Si no se pasan, la cabecera del ejecutor se dibuja exactamente
igual que antes**, así que el Módulo 04 no cambia. El módulo 05 (verificador) puede usar la misma
opción.

## Cómo se conecta con el resto

Las pantallas importan **solo** `frontend/shared/api/index.js` (la interfaz común). No usan
`ethers` ni MetaMask directamente, así que funcionan igual en modo `mock` y en modo `blockchain`
(se cambia en `frontend/config/modo.js`). Usan estas funciones:

- Lectura: `listarProyectos`, `obtenerProyecto`, `obtenerHitos`, `obtenerAportes`, `misProyectos`,
  `obtenerRol`, `reembolsoDisponible`, `hayVencimiento`, `obtenerHistorial`.
- Token: `obtenerSaldoToken`, `obtenerAllowance`, `autorizarTokens`, `solicitarFaucet`, `estadoFaucet`.
- Escritura: `depositar`, `retirarReembolso`, `cancelar`, `resolverFinanciacionVencida`.

Para la descripción del proyecto, los criterios de cada hito y los movimientos reutiliza helpers
del módulo 04 (`executor/js/interfaz-ejecutor.js`: `cargarMetadatos`, `obtenerTransacciones`,
`obtenerProyectoConHitos`, `ahoraCadena`, `enlaceTransaccion`). Si más adelante se mueven a
`shared/`, solo hay que cambiar esos imports.

## Cómo se aporta (dos transacciones)

1. **Validación en pantalla** (`validacion-aporte.js`): monto positivo, con hasta 6 decimales, no mayor
   a lo que falta para la meta ni a tu saldo; proyecto en `Financiando`; plazo vigente; la cuenta no es
   ejecutor ni verificador. Solo evita firmar algo que el contrato rechazaría: **la regla definitiva
   la aplica `HitoFund.depositar`**.
2. **Paso 1 · `approve`**: si lo autorizado no alcanza, se pide `autorizarTokens(monto)`.
   Si el usuario rechaza la firma, **no** se intenta el depósito.
3. **Paso 2 · `depositar`**: se envía y se espera la confirmación; luego se actualizan progreso,
   aporte y saldo, y se muestra un recibo con el comprobante.

Los montos son siempre `bigint` en unidades mínimas (htPEN, 6 decimales). Nunca `number`.

## Reembolsos y cancelación

- **Retirar reembolso** aparece solo si `reembolsoDisponible > 0` (proyecto `Cancelado` o `Fallido`).
  Tras retirar, el botón desaparece y se muestra "Ya retiraste tu reembolso".
- **Cancelar proyecto** aparece solo si el proyecto está `EnEjecucion` y `hayVencimiento` es verdadero.
  Mientras el hito o su revisión siguen vigentes se explica por qué no está disponible. Si aun así se
  intentara, el contrato lo rechaza y la pantalla muestra el motivo.
- **Cerrar financiación vencida** (`resolverFinanciacionVencida`) la puede ejecutar cualquiera cuando
  el plazo venció sin llegar a la meta; habilita los reembolsos.

## Cómo probarlo

### En el navegador (modo simulación)

1. Abrir la carpeta `frontend/` con VS Code y **Go Live** sobre `index.html`.
2. En la cabecera elegir **Financiador A** (o usar el panel naranja de simulación).
3. Catálogo → "Sensores IoT agroindustriales" → *Aportar a este proyecto* → monto → *Aportar*.
4. *Mis aportes*: ver el total aportado, el historial y retirar el reembolso del proyecto cancelado.

El panel de simulación permite avanzar el tiempo (+1 h, +1 d, +7 d), cambiar de cuenta y rechazar
la siguiente firma para probar el caso de firma rechazada.

### Pruebas automáticas

```
node --test tests/funder/funder-flow.test.mjs tests/funder/funder-escenarios.test.mjs
```

52 pruebas (51 pasan, 1 queda pendiente para el módulo 5), sin navegador:

- `funder-flow.test.mjs` (20): validación del aporte y flujo básico contra el adaptador mock.
- `funder-escenarios.test.mjs` (32): utilidades de pantalla (escapado de HTML, enlaces seguros, porcentajes, saldo custodiado),
  ciclo completo por roles, plazos (aceptación, financiación, revisión), cancelaciones, redondeo de reembolsos
  (lo devuelto + lo pagado = lo recaudado), aportes mínimos, red equivocada, sin billetera, ids inválidos y textos de monto raros.

Errores reales que salieron de estas pruebas y ya están corregidos en el módulo:
- Un monto escrito como `1,5` lo leía la utilidad compartida como 15 (diez veces más). El formulario ahora rechaza comas y espacios.
- Al cambiar de red o de datos la pantalla se redibujaba y borraba el monto escrito; ahora se conserva y se avisa si la red es incorrecta.

Pendiente fuera de este módulo: el simulador acepta rechazar un hito con el motivo vacío (lo debe exigir la pantalla del verificador).

| Prueba (Word) | Cubierta por |
|---|---|
| Catálogo y filtro | Prueba de catálogo + comprobación manual de filtros |
| Monto cero, negativo o superior al restante | `validarAporte` (varias pruebas) |
| `approve` rechazado → no se intenta depositar | "Firma rechazada en approve" |
| Depósito válido | "Aporte válido" |
| Cancelar durante revisión vigente | "Cancelar con revisión vigente..." |
| Reembolso proporcional y botón deshabilitado | "Reembolso: monto correcto, un solo retiro..." |

## Limitaciones

- Con `modo.js` en `'blockchain'` todo depende de que el Módulo 02 despliegue el token y `HitoFund`
  en Sepolia y complete `frontend/config/contratos.js`. Hasta entonces solo funciona en modo `mock`.
- El filtro por texto y categoría se hace en el navegador sobre la lista completa; con muchos
  proyectos habría que paginar.
- Los enlaces de evidencia (Drive) se abren en otra pestaña; la página no puede comprobar que el
  contenido sea verdadero, solo mostrar el SHA-256 registrado.
- Las pruebas visuales (maquetación, responsive) se hicieron a mano; no hay pruebas automáticas de
  navegador.

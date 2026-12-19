# Módulo 01 · Contrato inteligente HitoFund

Documentación de `contracts/core/HitoFund.sol` y `contracts/core/HitoFundTypes.sol`, según el código desplegado en Sepolia en [`0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572`](https://sepolia.etherscan.io/address/0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572#code). El token se describe en [02-despliegue.md](02-despliegue.md).

## 1. Qué hace

Custodia aportes en un token ERC-20 (htPEN, 6 decimales) y los libera al ejecutor hito por hito, solo cuando el verificador aprueba. Si el proyecto se detiene, cada aportante retira su parte del saldo no pagado.

- No tiene `owner`, pausa, actualización ni función de retiro administrativo.
- El token se fija en el constructor (`immutable`); el constructor rechaza la dirección cero con `Token invalido`.
- Usa `SafeERC20` y `ReentrancyGuard` de OpenZeppelin 5.4.0. `depositar`, `aprobarHito` y `retirarReembolso` son `nonReentrant`.
- No recibe ETH: no hay funciones `payable`.

## 2. Roles

| Rol | Quién es | Puede |
|---|---|---|
| Ejecutor | Quien llama a `crearProyecto`. | Presentar evidencias y cancelar. |
| Verificador | La dirección indicada al crear; distinta del ejecutor. | Aceptar o rechazar el encargo, aprobar o rechazar hitos y cancelar si hay un vencimiento. |
| Aportante | Cualquier cuenta que no sea el ejecutor ni el verificador de ese proyecto. | Aportar, cancelar si hay un vencimiento y retirar su reembolso. |
| Cualquiera | Cualquier cuenta. | Cerrar una aceptación o una financiación vencidas y leer datos. |

Los roles son por proyecto: una misma cuenta puede ser ejecutora en uno y aportante en otro.

## 3. Estados

### Proyecto (`EstadoProyecto`)

| Valor | Estado | Significado | Cómo se llega |
|---:|---|---|---|
| 0 | `EsperandoVerificador` | Creado, sin fondos. | `crearProyecto`. |
| 1 | `Financiando` | Admite aportes. | `aceptarVerificador`. |
| 2 | `EnEjecucion` | Meta completa; se resuelven los hitos. | El aporte que completa la meta. |
| 3 | `Completado` | Todos los hitos pagados. Final. | Aprobar el último hito. |
| 4 | `Anulado` | Cerrado sin haber recibido fondos. Final. | Encargo rechazado, aceptación vencida o cancelación sin aportes. |
| 5 | `Fallido` | No llegó a la meta a tiempo. Final, con reembolsos. | `resolverFinanciacionVencida`. |
| 6 | `Cancelado` | Detenido con fondos. Final, con reembolsos. | `cancelar`. |

```text
EsperandoVerificador ──aceptar──> Financiando ──meta completa──> EnEjecucion ──último hito──> Completado
        │                           │      │                          │
        └──> Anulado <──sin aportes─┘      └──vence──> Fallido        └──cancelar──> Cancelado
                                    └──cancelar con aportes──> Cancelado
```

### Hito (`EstadoHito`)

`Pendiente` (0) → `EnRevision` (1) → `Aprobado` (2) o `Rechazado` (3). Un hito rechazado puede volver a `EnRevision` mientras no venza su fecha límite. Los hitos se resuelven en orden; `hitoActual` es el índice (desde 0) del que toca.

## 4. Estructuras

`DatosProyecto` (entrada de `crearProyecto`, en este orden): `titulo`, `categoria`, `verificador`, `meta`, `fechaLimiteAceptacion`, `fechaLimiteFinanciacion`, `plazoRevision`, `metadatosURI`, `metadatosHash`.

`Proyecto`: `id`, `ejecutor`, `verificador`, `titulo`, `categoria`, `meta`, `recaudado`, `pagado`, `fechaLimiteAceptacion`, `fechaLimiteFinanciacion`, `plazoRevision`, `metadatosURI`, `metadatosHash`, `estado`, `hitoActual`, `cantidadHitos`, `saldoReembolsable`, `totalReembolsado`, `creadoEn`.

`Hito`: `entregable`, `monto`, `fechaLimite`, `estado`, `evidenciaURI`, `evidenciaHash`, `fechaEnvio`, `motivoRechazo`, `intentos`.

`Categoria`: `Empresarial` (0), `Universitario` (1), `Independiente` (2), `Social` (3). Las cuatro usan la misma lógica.

Montos en unidades mínimas del token (1 htPEN = 1 000 000). Fechas en segundos Unix; `plazoRevision` en segundos.

`metadatosURI` y `evidenciaURI` son texto libre: el contrato no los abre ni comprueba su contenido. La aplicación publica los metadatos en un GitHub Gist y las evidencias en Google Drive (el comentario del código que menciona Drive para los metadatos quedó desactualizado).

## 5. Funciones de escritura

Todas, salvo `crearProyecto`, exigen que el proyecto exista (`Proyecto inexistente`).

| Función | Parámetros | Quién | Estado requerido | Condiciones y efecto |
|---|---|---|---|---|
| `crearProyecto` | `datos`, `entregables[]`, `montos[]`, `fechasLimite[]` → `id` | Cualquiera (queda como ejecutor) | - | Ver 5.1. Deja el proyecto en `EsperandoVerificador`. |
| `aceptarVerificador` | `id` | Verificador | `EsperandoVerificador` | Hasta `fechaLimiteAceptacion` inclusive. Pasa a `Financiando`. |
| `rechazarEncargo` | `id` | Verificador | `EsperandoVerificador` | Sin límite de fecha. Pasa a `Anulado`. |
| `resolverAceptacionVencida` | `id` | Cualquiera | `EsperandoVerificador` | Solo después de `fechaLimiteAceptacion`. Pasa a `Anulado`. |
| `depositar` | `id`, `monto` | No ejecutor ni verificador | `Financiando` | Ver 5.2. |
| `resolverFinanciacionVencida` | `id` | Cualquiera | `Financiando` | Solo después de `fechaLimiteFinanciacion`. Pasa a `Fallido` y fija `saldoReembolsable = recaudado`. |
| `presentarEvidencia` | `id`, `indiceHito`, `enlace`, `hash` | Ejecutor | `EnEjecucion` | Hito actual, `Pendiente` o `Rechazado`, hasta su `fechaLimite` inclusive; enlace y hash no vacíos. Pasa a `EnRevision`, guarda `fechaEnvio` y suma un intento. |
| `aprobarHito` | `id` | Verificador | `EnEjecucion` | Hito actual `EnRevision`, hasta `fechaEnvio + plazoRevision` inclusive. Paga el monto al ejecutor y avanza; si era el último, `Completado`. |
| `rechazarHito` | `id`, `motivo` | Verificador | `EnEjecucion` | Motivo no vacío, mismo plazo que aprobar. Pasa el hito a `Rechazado`. |
| `cancelar` | `id` | Ver 5.3 | Ver 5.3 | Detiene el proyecto. |
| `retirarReembolso` | `id` | Aportante | `Cancelado` o `Fallido` | Una sola vez por cuenta. Ver 5.4. |

### 5.1 Validaciones de `crearProyecto`

- Título no vacío.
- Verificador distinto de la dirección cero y del ejecutor.
- `fechaLimiteAceptacion` futura y `fechaLimiteFinanciacion` posterior a ella.
- `plazoRevision` mayor que cero.
- `metadatosURI` y `metadatosHash` no vacíos.
- Entre 1 y `MAX_HITOS` (10) hitos, con las tres listas del mismo tamaño.
- Cada hito con monto positivo, entregable no vacío y fecha límite posterior a la anterior; la primera, posterior al cierre de la financiación.
- La suma de los montos es igual a la meta.

### 5.2 `depositar`

Exige plazo de financiación vigente, monto positivo, que no supere lo que falta para la meta, saldo suficiente y `approve` previo al contrato por al menos ese monto. Una cuenta puede aportar varias veces. Al completar la meta, el proyecto pasa a `EnEjecucion` en la misma transacción.

### 5.3 Permisos de `cancelar`

| Estado | Quién | Condición | Resultado |
|---|---|---|---|
| `EsperandoVerificador` | Solo el ejecutor | - | `Anulado`. |
| `Financiando` | Solo el ejecutor | - | `Anulado` si nadie aportó; si no, `Cancelado`. |
| `EnEjecucion` | Ejecutor | Sin revisión vigente. | `Cancelado`. |
| `EnEjecucion` | Verificador o aportante | Vencimiento del hito actual o de su revisión. | `Cancelado`. |
| Otro | Nadie | - | `El proyecto no se puede cancelar en este estado`. |

Hay **revisión vigente** si el hito actual está `EnRevision` y no pasó `fechaEnvio + plazoRevision`. Hay **vencimiento** si, con el hito `EnRevision`, pasó ese plazo, o si, en otro caso, pasó la `fechaLimite` del hito.

Al cancelar con fondos se fija `saldoReembolsable = recaudado - pagado`.

### 5.4 Cálculo del reembolso

Cada aportante recibe `aporte × saldoReembolsable / recaudado`, redondeado hacia abajo. El último en retirar recibe `saldoReembolsable - totalReembolsado`, que incluye el residuo del redondeo. Un aporte muy pequeño puede redondear a 0: la cuenta queda marcada como reembolsada sin transferencia.

## 6. Funciones de lectura

| Función | Devuelve |
|---|---|
| `obtenerProyecto(id)` | El `Proyecto`. |
| `obtenerHitos(id)` | Todos los hitos. |
| `obtenerHito(id, indiceHito)` | Un hito (`Hito inexistente` si el índice no existe). |
| `obtenerAportantes(id)` | Direcciones que aportaron, en orden del primer aporte. |
| `reembolsoDisponible(id, cuenta)` | Lo que recibiría hoy; 0 si no corresponde. |
| `hayVencimiento(id)` | `true` si está en ejecución y venció el hito actual o su revisión. |
| `aportes(id, cuenta)` | Total aportado. |
| `reembolsado(id, cuenta)` | Si ya retiró. |
| `totalProyectos()` | Cantidad de proyectos; los ids empiezan en 1. |
| `token()` | Dirección del token. |
| `MAX_HITOS()` | 10. |

## 7. Eventos

`id` e `indiceHito` van indexados, igual que las direcciones señaladas con `*`.

| Evento | Parámetros | Cuándo |
|---|---|---|
| `ProyectoCreado` | `id`, `ejecutor*`, `verificador*`, `meta`, `categoria` | Al crear. |
| `EncargoAceptado` | `id`, `verificador*` | El verificador acepta. |
| `EncargoRechazado` | `id`, `verificador*` | El verificador rechaza (seguido de `ProyectoAnulado`). |
| `ProyectoAnulado` | `id`, `por*` | El proyecto pasa a `Anulado`. |
| `AporteRealizado` | `id`, `aportante*`, `monto`, `recaudado` | Cada aporte. |
| `FinanciacionCompletada` | `id`, `recaudado` | Al llegar a la meta. |
| `FinanciacionFallida` | `id`, `recaudado` | Al resolver una financiación vencida. |
| `EvidenciaPresentada` | `id`, `indiceHito`, `enlace`, `hash`, `intento` | Cada entrega. |
| `HitoAprobado` | `id`, `indiceHito`, `monto`, `ejecutor` (sin indexar) | Al aprobar y pagar. |
| `HitoRechazado` | `id`, `indiceHito`, `motivo` | Al rechazar. |
| `ProyectoCompletado` | `id`, `pagado` | Tras el último hito. |
| `ProyectoCancelado` | `id`, `por*`, `saldoReembolsable` | Al cancelar con fondos o en ejecución. |
| `ReembolsoRetirado` | `id`, `aportante*`, `monto` | Cada retiro. |

## 8. Decisiones conocidas

Se mantienen así en la versión desplegada:

- **Revisión vencida.** Si el verificador no decide a tiempo, no hay aprobación ni rechazo automáticos: ya no puede aprobar ni rechazar, el ejecutor no puede reenviar (el hito sigue `EnRevision`) y la única salida es `cancelar`. El ejecutor no cobra ese hito aunque lo haya entregado.
- **Fechas entre hitos.** Las fechas límite se fijan al crear y no se recorren. Si un rechazo o una revisión se alargan, el hito siguiente conserva su fecha, que puede quedar muy cerca o ya vencida.

## 9. Limitaciones

- Nada se ejecuta solo: un plazo vencido no cambia el estado hasta que alguien envía la transacción.
- El contrato no comprueba que la evidencia o los metadatos sean verdaderos, accesibles o coincidan con su hash: eso lo hacen el verificador y la interfaz.
- El verificador es una sola cuenta, sin sustitución, arbitraje ni remuneración. Puede rechazar una entrega tras otra o no responder.
- El ejecutor puede desistir en ejecución siempre que no haya una revisión vigente, incluso justo después de un rechazo.
- Un aportante no puede retirar su aporte mientras el proyecto está en `Financiando`.
- `rechazarHito` solo exige un motivo no vacío: acepta espacios (la pantalla del verificador los descarta).
- No hay máximo para `plazoRevision` ni para las fechas; la interfaz limita el plazo a 90 días y las fechas a 5 años.
- Los reembolsos se retiran uno a uno; lo que nadie retire queda en el contrato.
- Los datos, incluidos enlaces y motivos, son públicos en la cadena.
- El token es de demostración y cualquiera puede obtenerlo en su faucet: no representa dinero.

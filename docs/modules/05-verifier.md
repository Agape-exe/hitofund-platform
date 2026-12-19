# Módulo 05 · Verificador

HTML + CSS + JavaScript con módulos ES, ejecutado con Live Server.

## Qué hace

Es la parte de HitoFund que usa quien **verifica** proyectos: acepta o rechaza el encargo, revisa la
evidencia de cada hito y consulta lo que ya decidió.

| Pantalla | Archivo (`frontend/verifier/`) | Para qué sirve |
|---|---|---|
| Mis encargos | `index.html` | Proyectos en los que la cuenta es verificador, en tres grupos: esperan aceptación, con un hito por revisar y el resto. |
| Encargo | `assigned-project.html?id=N` | Descripción, hitos, criterios y datos del proyecto; aceptar o rechazar, o cerrar el encargo si venció el plazo de aceptación. Avisa si la cuenta también es ejecutor o aportante. |
| Revisar hito | `review.html?id=N` | Entrega del hito actual, comprobación del SHA-256 del archivo, y aprobar (paga al ejecutor) o rechazar con motivo. Si vence la revisión o el plazo de entrega, permite cancelar el proyecto. |
| Historial | `history.html` | Decisiones de la cuenta: encargos aceptados y rechazados, hitos aprobados (con el monto pagado) y rechazados (con el motivo). |

### Historial

- Cada fila muestra fecha, proyecto (con su **estado actual** y enlace al encargo), hito, decisión,
  detalle y comprobante (hash de la transacción). El enlace a Etherscan solo aparece en modo
  `blockchain`.
- Va de la decisión más reciente a la más antigua y se filtra por proyecto y por tipo de decisión.
- Una anulación por plazo de aceptación vencido **no** es una decisión del verificador y no aparece,
  aunque la haya cerrado el propio verificador.
- Tiene estados propios para: sin billetera, red incorrecta, sin historial y error de lectura.

## Archivos propios

```
frontend/verifier/      index.html, assigned-project.html, review.html, history.html
frontend/verifier/js/   mis-encargos.js, proyecto-asignado.js, revision-hito.js, pagina-historial.js  (pantallas)
                        encargos.js, revision.js, historial.js                                        (reglas, sin DOM)
                        comun-verificador.js                                                          (cabecera y estados)
tests/verifier/         verifier-encargos.test.mjs, verifier-revision.test.mjs, verifier-historial.test.mjs
docs/modules/05-verifier.md
```

`encargos.js`, `revision.js` e `historial.js` no tocan el DOM. Las funciones que leen o firman reciben
la `api` por parámetro, así que se prueban en Node con el adaptador mock.

## Cómo se conecta con el resto

Las pantallas usan la interfaz común (`frontend/shared/api/index.js`). No usan `ethers` ni MetaMask
directamente. Funciones de la interfaz que usan:

| Para qué | Funciones |
|---|---|
| Billetera y red | `conectar`, `obtenerCuenta`, `obtenerRed`, `cambiarRed`, `obtenerTiempo` |
| Lecturas | `misProyectos`, `obtenerProyecto`, `obtenerHitos`, `obtenerAportes`, `obtenerHistorial` |
| Encargo | `aceptarVerificador`, `rechazarEncargo`, `resolverAceptacionVencida` |
| Revisión | `aprobarHito`, `rechazarHito` |
| Cancelación por vencimiento | `hayVencimiento`, `cancelar` |

Además reutilizan:

- `executor/js/interfaz-ejecutor.js`: `ahoraCadena`, `cargarMetadatos`, `obtenerProyectoConHitos`,
  `enlaceTransaccion`.
- `catalog/js/comun.js`: formato de fechas y montos, etiquetas de estado, `tarjetaProyecto`, `urlSegura`.
- `shared/evidence/hash.js` y `html.js`, y la cabecera `shared/navigation/header.js`.

## Decisiones de diseño

- **No se aprueba si el hash no coincide.** El verificador descarga la evidencia y la selecciona en la
  pantalla; el SHA-256 se calcula en el navegador (no se sube el archivo) y el botón de aprobar no se
  habilita hasta que coincida con el registrado. Que coincida solo indica que es el mismo archivo, no
  que su contenido sea verdadero ni que cumpla el criterio.
- **Rechazar no depende del archivo**: se puede rechazar aunque no coincida o no se pueda descargar.
  El motivo es obligatorio y no puede ser solo espacios.
- **Confirmación adicional sin criterios verificados.** Los criterios salen del JSON de metadatos y
  solo se muestran si su SHA-256 coincide con `metadatosHash`. Si no se pueden verificar, para aprobar
  hay que marcar además que se entiende y se quiere aprobar de todos modos.
- **Aprobar pide confirmación** con el monto y la dirección del ejecutor.
- **Cancelar solo aparece cuando corresponde**: cuenta del verificador designado y `hayVencimiento`
  verdadero. Pide confirmación con el saldo que podrán retirar los aportantes. Si venció la entrega sin
  evidencia presentada, se llega desde el detalle del encargo.
- **Se vuelve a leer antes de firmar.** Si cambió el estado, el intento o el hash desde que se abrió la
  página, no se firma nada. Las reglas definitivas las aplica el contrato.
- **Montos en `bigint`** y texto de usuario (títulos, entregables, motivos) escapado antes de mostrarlo.
- **El historial sale de los eventos.** `HitoAprobado` y `HitoRechazado` no llevan la dirección del
  verificador, así que se atribuyen por el proyecto: solo su verificador designado puede tomar esas
  decisiones. El rechazo de un encargo se reconoce por `EncargoRechazado`, no por `ProyectoAnulado`,
  que también se emite en otras anulaciones.

## Publicación de los metadatos y las evidencias

El JSON de metadatos (descripción y criterios) se publica en un **Gist de GitHub**, porque Google Drive
no permite leerlo desde el navegador:

1. Descargar el JSON desde la pantalla de crear proyecto.
2. Publicarlo sin abrirlo ni editarlo, para conservar los bytes exactos del SHA-256:

   ```bash
   gh gist create hitofund-metadata.json
   ```

3. Abrir el archivo en el Gist, pulsar **Raw** y usar esa URL como `metadatosURI`.

Las **evidencias** de los hitos siguen en **Google Drive**; el verificador las abre y descarga desde el
enlace registrado.

**Cualquiera que tenga el enlace puede leer el Gist**, aunque no esté listado. Usar solo datos ficticios.

En la prueba manual del 19/12/2026 se observó la lectura de criterios desde un Gist real y la coincidencia del hash de evidencia en la interfaz. La comprobación independiente del SHA-256 de los metadatos sigue pendiente. Véase el [registro de pruebas reales](02-pruebas-sepolia.md).

## Cómo probarlo

### En el navegador (modo mock)

1. Cambiar en la copia local `frontend/config/modo.js` a `'mock'` (al terminar, volver a `'blockchain'`).
2. Abrir `frontend/verifier/index.html` con Live Server.
3. En la cabecera elegir **Verificador 1**.
4. *Mis encargos* → "Biblioteca comunitaria itinerante" → *Aceptar encargo* → *Sí, aceptar*.
5. "Robot velocista" → *Revisar hito*. Seleccionar
   `frontend/shared/mocks/archivos/evidencias/robot-velocista-hito1-alterado.txt`: debe avisar que no
   coincide. Seleccionar `robot-velocista-hito1.txt`: coincide.
6. Marcar que se revisó el criterio → *Aprobar hito* → *Sí, aprobar y pagar*.
7. *Historial*: deben aparecer el encargo aceptado y el hito aprobado con 800 htPEN. Probar los filtros.

El panel de simulación permite cambiar de cuenta, avanzar el tiempo, simular otra red y *Reiniciar
datos de ejemplo*. Con **Visitante** el historial queda vacío.

### Pruebas automáticas

Desde la raíz del repositorio:

```bash
node --test "tests/verifier/*.test.mjs"
```

- `verifier-encargos.test.mjs` (11): grupos del panel, permisos, aceptar, rechazar, plazos y conflicto de intereses.
- `verifier-revision.test.mjs` (17): integridad, requisitos para aprobar, pago, rechazo y reenvío, plazos, datos cambiados y cancelación por vencimiento.
- `verifier-historial.test.mjs` (8): proyectos de la cuenta, los cuatro tipos de decisión, orden, filtros,
  anulación por plazo e historial vacío.

## Limitaciones

- No se probó en modo `blockchain` (MetaMask y Sepolia), incluido el enlace a Etherscan del historial.
- El historial solo lista las cuatro decisiones. No incluye cancelar un proyecto ni cerrar un encargo vencido.
- Para armar el historial se leen todos los eventos y se filtran en el navegador, sin paginar. En modo
  `blockchain` esa lectura recorre los bloques desde el despliegue, así que tardará más a medida que
  crezca la cadena.
- En modo `blockchain`, si no se puede leer el bloque de un evento, su fecha se muestra como `—`.
- En modo mock los comprobantes (`mock-tx-000001`) no son hashes reales.
- La pantalla no descarga la evidencia: el verificador debe bajarla y seleccionarla a mano.
- Los metadatos pueden verse en un navegador y no en otro: primero se usa la copia local que guarda quien
  creó el proyecto y, si no existe, se descarga `metadatosURI`.
- No hay pruebas automáticas de navegador: las de `tests/e2e/` recorren la lógica con el adaptador mock,
  y las pantallas se comprobaron a mano.
- La cancelación por vencimiento no se probó en Sepolia.

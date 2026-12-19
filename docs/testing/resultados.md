# Resultados de las pruebas

Consolidado al 19/12/2026. Separa lo que se ejecuta automáticamente, lo que se probó a mano en Sepolia y lo que no se ha probado en la cadena.

## 1. Pruebas automáticas

No usan la cadena: corren contra el adaptador mock o contra una billetera simulada.

### 1.1 Node.js

Ejecutadas con Node 24.13.0 sobre `develop` (`dd479d4`) más las pruebas integrales de `tests/e2e/`:

```bash
node --test tests/*/*.mjs
```

**147 pruebas: 147 aprobadas, 0 fallidas, 0 pendientes.**

| Archivo | Casos | Qué cubre |
|---|---:|---|
| `tests/blockchain/blockchain-adapter.test.mjs` | 18 | Adaptador blockchain con proveedor simulado. |
| `tests/e2e/flujos-integrales.test.mjs` | 9 | Flujos completos (ver abajo). |
| `tests/evidence/hash-and-metadata.test.mjs` | 8 | SHA-256 y metadatos. |
| `tests/executor/enlace-metadatos.test.mjs` | 5 | Enlace de Gist. |
| `tests/executor/executor-flow.test.mjs` | 19 | Publicación y evidencias. |
| `tests/funder/funder-escenarios.test.mjs` | 32 | Casos límite de aportes, plazos y reembolsos. |
| `tests/funder/funder-flow.test.mjs` | 20 | Catálogo y aportes. |
| `tests/verifier/verifier-encargos.test.mjs` | 11 | Aceptación de encargos. |
| `tests/verifier/verifier-historial.test.mjs` | 8 | Historial de decisiones. |
| `tests/verifier/verifier-revision.test.mjs` | 17 | Revisión y cancelación por vencimiento. |

Flujos integrales: completado, rechazo y reenvío, financiación fallida, cancelación durante la financiación, cancelación en ejecución con reparto proporcional, encargo rechazado, y vencimientos de aceptación, entrega y revisión. El vencimiento de la financiación es el caso de financiación fallida.

### 1.2 Páginas del navegador

Servidas con un servidor estático de Python (no con Live Server), sin errores en la consola:

| Página | Resultado |
|---|---|
| `tests/blockchain/index.html` | 60 de 60 aprobadas. |
| `tests/blockchain/billetera.html` | 18 de 18 aprobadas. |

### 1.3 Contratos en Remix

| Archivo | Estado |
|---|---|
| `tests/token/HitoFundToken_test.sol` | 12 aprobadas, 0 fallidas, según la captura registrada por el Estudiante 2 en [02-despliegue.md](../modules/02-despliegue.md). No se repitió en esta consolidación. |
| `tests/core/HitoFundFlujo_test.sol` | 11 aprobadas, 0 fallidas (1.80 s), según las capturas de la ejecución del Estudiante 2 en Remix IDE 2.6.21. |
| `tests/core/HitoFundReembolsos_test.sol` | 8 aprobadas, 0 fallidas (1.56 s), mismas capturas. |

Para `HitoFund`, la captura del compilador muestra `0.8.30+commit.73712a01`, EVM `shanghai`, optimizador de 200 ejecuciones, Via IR desactivado y sin archivo de configuración. Quien ejecutó indica que fijó OpenZeppelin con `remappings.txt`; las capturas no muestran su versión. Las pruebas no cubren plazos vencidos ni eventos. Los pasos están en [tests/core/README.md](../../tests/core/README.md).

## 2. Pruebas manuales en Sepolia

Registro completo, con los hashes de transacción, en [02-pruebas-sepolia.md](../modules/02-pruebas-sepolia.md). Se hicieron el 19/12/2026 con MetaMask sobre `develop` (`bc71c5c`), antes de los cambios posteriores de la interfaz.

| Escenario | Resultado registrado |
|---|---|
| Proyecto #1: crear, aceptar, dos aportes hasta la meta, rechazo y reenvío del hito 1, aprobación de los dos hitos. | Completado; 100 htPEN pagados al ejecutor. |
| Proyecto #2: crear, aceptar, un aporte, cancelación del ejecutor durante la financiación y reembolso. | Cancelado; 20 htPEN devueltos al financiador. |
| Lectura de criterios desde un Gist y coincidencia del hash de la evidencia en pantalla. | Observado por quien probó; no verificable con los recibos. |

## 3. Casos no probados en la cadena

Algunos están cubiertos con el adaptador mock, pero ninguno se ha ejecutado en Sepolia:

- Vencimientos de aceptación, financiación, entrega y revisión, con su resolución o cancelación.
- Rechazo del encargo (`rechazarEncargo`).
- Cancelación en ejecución, cancelación antes de aceptar y cancelación sin aportes.
- Financiación fallida y sus reembolsos.
- Reembolso proporcional entre varios aportantes y residuo del redondeo.
- Cancelación por vencimiento desde la pantalla del verificador.
- Publicación de un proyecto con el formulario actual y `gh gist create`.
- Historial del verificador y sus enlaces a Etherscan.
- Segundo uso del faucet tras 24 horas.
- Comprobación independiente del SHA-256 de los metadatos y de las evidencias.
- Notificación `escuchar('datos')`.

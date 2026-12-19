# Módulo 02 · Pruebas reales en Sepolia

**Fecha de la prueba manual:** 19/12/2026. Se utilizó MetaMask con el frontend en modo `blockchain`, sobre `develop` (`bc71c5c`, merge del PR #17).

## Configuración y cuentas

- Red Ethereum Sepolia (`chainId = 11155111`, `0xaa36a7`).
- [HitoFund](https://sepolia.etherscan.io/address/0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572).
- [HitoFundToken](https://sepolia.etherscan.io/address/0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f) (`htPEN`, 6 decimales).

| Rol | Cuenta |
|---|---|
| Ejecutor (E) | `0xc5A0a4E4CdB6d4dDA76763FB32b4BA21c7A7b0E8` |
| Verificador (V) | `0xBd4023b7cc52D2B70b18F83a57a8dfa978A321ce` |
| Financiador A | `0x9B37966cDF4905D53BA54822A264B751Aa908FeC` |
| Financiador B | `0xf0ee07DBCaC2815cE5593718740a0A29ED177D01` |

## Comprobación en cadena

Se consultó el RPC público configurado en `frontend/config/contratos.js` (`https://ethereum-sepolia-rpc.publicnode.com`) mediante `eth_chainId`, `eth_getLogs`, `eth_getTransactionReceipt` y `eth_call`. Se recuperaron 17 eventos de HitoFund desde el bloque de despliegue registrado (`0xbcbf9b`, 12369819) hasta `0xbcc12c`. Los 15 recibos de las transacciones correspondientes tienen `status = 0x1`. Las cuentas emisoras y los datos de los eventos coinciden con los pasos de la prueba manual. Las transferencias del token se contrastaron con los eventos `Transfer` de los mismos recibos. Las consultas fueron de solo lectura.

### Proyecto #1 · Financiación y ejecución completa

| Paso | Cuenta | Evento y resultado | Hash de transacción (Etherscan) |
|---|---|---|---|
| 1 | E | `ProyectoCreado`, ID 1, meta 100 htPEN y V como verificador. | [0xc9dcfe223a14b6b3a5171be1a56a7d7281b1a968598589ed232c4f71cc33ba8a](https://sepolia.etherscan.io/tx/0xc9dcfe223a14b6b3a5171be1a56a7d7281b1a968598589ed232c4f71cc33ba8a) |
| 2 | V | `EncargoAceptado`, inicio de financiación. | [0x6a310d5959772d04e478ce08140da67bf29ed89fdb49ba65064b1fdc46ad06e0](https://sepolia.etherscan.io/tx/0x6a310d5959772d04e478ce08140da67bf29ed89fdb49ba65064b1fdc46ad06e0) |
| 3 | A | `AporteRealizado`, 40 htPEN; acumulado 40. Transferencia de A al contrato confirmada. | [0xf2644b0abbc577396d908a0d50895030225be2a8c655f8267bde48b0b88bfd60](https://sepolia.etherscan.io/tx/0xf2644b0abbc577396d908a0d50895030225be2a8c655f8267bde48b0b88bfd60) |
| 4 | B | `AporteRealizado`, 60 htPEN; acumulado 100. `FinanciacionCompletada` en la misma transacción. Transferencia de B al contrato confirmada. | [0xdcb83bb04d8d1669db42532d6812673e0829aaa3e8cba655aad9c03b729b105a](https://sepolia.etherscan.io/tx/0xdcb83bb04d8d1669db42532d6812673e0829aaa3e8cba655aad9c03b729b105a) |
| 5 | E | `EvidenciaPresentada`, hito 1 (índice 0), intento 1. | [0x882a85b2968383e0c645f92e9719eaebc4000a803ad59cfef19b8bad86c4c7e8](https://sepolia.etherscan.io/tx/0x882a85b2968383e0c645f92e9719eaebc4000a803ad59cfef19b8bad86c4c7e8) |
| 6 | V | `HitoRechazado`, índice 0. Motivo registrado: «Falta el diagrama del robot. Subir el documento corregido.» | [0x5209ca0c3a33e8f8c30e409e6f0bcbfc3fa52e46486118307c6f74533bc00106](https://sepolia.etherscan.io/tx/0x5209ca0c3a33e8f8c30e409e6f0bcbfc3fa52e46486118307c6f74533bc00106) |
| 7 | E | `EvidenciaPresentada`, índice 0, intento 2, nuevo enlace y hash. | [0x3a39a519ece80ea128c20462ef1a82f8fa6e6ff1bd11b7ce40c38f66e37a89b7](https://sepolia.etherscan.io/tx/0x3a39a519ece80ea128c20462ef1a82f8fa6e6ff1bd11b7ce40c38f66e37a89b7) |
| 8 | V | `HitoAprobado`, índice 0, pago de 40 htPEN. Transferencia del contrato al ejecutor confirmada. | [0x11e0800b9afbf5d179a08a8636afe2d3739b105306331723a5e5d65e6023844c](https://sepolia.etherscan.io/tx/0x11e0800b9afbf5d179a08a8636afe2d3739b105306331723a5e5d65e6023844c) |
| 9 | E | `EvidenciaPresentada`, hito 2 (índice 1), intento 1. | [0xd108c38216d783bc3e5575a185720c03290fd0187dca122423a94ab3eea2bd5b](https://sepolia.etherscan.io/tx/0xd108c38216d783bc3e5575a185720c03290fd0187dca122423a94ab3eea2bd5b) |
| 10 | V | `HitoAprobado`, índice 1, pago de 60 htPEN. `ProyectoCompletado`, total pagado 100 htPEN. Transferencia al ejecutor confirmada. | [0x59479b13271747b0a3d9321c0e0f8c47a84b5110dd62afe7cb468054bc152c35](https://sepolia.etherscan.io/tx/0x59479b13271747b0a3d9321c0e0f8c47a84b5110dd62afe7cb468054bc152c35) |

Los tres eventos de evidencia contienen enlaces de Google Drive y los siguientes hashes de archivo, registrados en cadena:

| Hito / intento | Hash |
|---|---|
| 1 / 1 | `0x255d3e51a9aa48e0ebb505b5a4000ab989636c041e18ecf9860b48552b8bd3bc` |
| 1 / 2 | `0xf7dcc4e5a53ea94917f63e0f75767f34bdd0e8e8571424e9d151d78fbce64c79` |
| 2 / 1 | `0xe296bd4021a773d3e5c4fabd8e6c80b2d58308bb11df72aa020a769a3ff4157c` |

Resultado: completado, con 100 htPEN recaudados y 100 pagados al ejecutor; se confirmó la iteración de rechazo y reenvío del primer hito.

### Proyecto #2 · Cancelación y reembolso

| Paso | Cuenta | Evento y resultado | Hash de transacción (Etherscan) |
|---|---|---|---|
| 1 | E | `ProyectoCreado`, ID 2, meta 100 htPEN y V como verificador. | [0xf41755e188ecdc308448547a32fecdfea9a7067a723ce67984ed880395dd4005](https://sepolia.etherscan.io/tx/0xf41755e188ecdc308448547a32fecdfea9a7067a723ce67984ed880395dd4005) |
| 2 | V | `EncargoAceptado`, inicio de financiación. | [0x3f1fea43a4263032c244c9d7f590cc5bd87eadd8a3e537b646db81ce61f4968c](https://sepolia.etherscan.io/tx/0x3f1fea43a4263032c244c9d7f590cc5bd87eadd8a3e537b646db81ce61f4968c) |
| 3 | A | `AporteRealizado`, 20 htPEN; acumulado 20. Transferencia al contrato confirmada. | [0x02445e1c5c2c4466de8fc3431eff76c18d90660cb241f3c7b4c6fbb36d1e69b9](https://sepolia.etherscan.io/tx/0x02445e1c5c2c4466de8fc3431eff76c18d90660cb241f3c7b4c6fbb36d1e69b9) |
| 4 | E | `ProyectoCancelado`, saldo reembolsable 20 htPEN. | [0x9aff9689ce5ba8cdd5ac9ea1189927cdf23feccb9f1d741d234069c75b9ba8b0](https://sepolia.etherscan.io/tx/0x9aff9689ce5ba8cdd5ac9ea1189927cdf23feccb9f1d741d234069c75b9ba8b0) |
| 5 | A | `ReembolsoRetirado`, 20 htPEN. Transferencia del contrato a A confirmada. | [0x7142f3cefe81eeac7e74c33f62dd20e64e148b09d21b48222942ee87f1f75233](https://sepolia.etherscan.io/tx/0x7142f3cefe81eeac7e74c33f62dd20e64e148b09d21b48222942ee87f1f75233) |

Se verificó `balanceOf(A)` mediante `eth_call` en bloques históricos:

| Bloque | Momento | Saldo htPEN |
|---|---|---:|
| `0xbcc11c` | Antes del aporte | 4960 |
| `0xbcc11d` | Después del aporte | 4940 |
| `0xbcc124` | Antes del reembolso | 4940 |
| `0xbcc125` | Después del reembolso | 4960 |

Resultado: cancelación por el ejecutor y devolución íntegra de los 20 htPEN al financiador A, tal como se observó en pantalla.

## Observaciones de la prueba manual en pantalla

Estas comprobaciones fueron reportadas por la persona que realizó la prueba con MetaMask. Los eventos y recibos por sí solos no permiten verificar el comportamiento visual:

- Se leyeron los criterios de aceptación desde los metadatos publicados en GitHub Gist.
- La interfaz mostró la coincidencia del hash de la evidencia con el registrado. No se recalculó independientemente el SHA-256 de los archivos originales durante la consulta de cadena.
- Se observaron bloqueos de acciones en la interfaz según el estado del flujo. No se detallaron los controles concretos bloqueados.
- El detalle del ejecutor muestra la etiqueta «Drive» para metadatos publicados en Gist. Queda anotada la discrepancia de la etiqueta para una corrección posterior.

## Cobertura pendiente

- Vencimientos de plazos de aceptación, financiación, entrega y revisión, incluyendo sus vías de resolución o cancelación.
- Rechazo del encargo por el verificador (`rechazarEncargo`), distinto del rechazo de un hito ya probado.
- Segundo uso del faucet tras 24 horas y comprobación de sus límites exactos.
- Comprobación independiente del SHA-256 de los metadatos del Gist y de los archivos originales de evidencia.
- Comprobación específica de la notificación `escuchar('datos')` en Sepolia.

El entorno local de la prueba quedó cerrado, con `MODO = 'mock'` restaurado y el servidor de prueba apagado.

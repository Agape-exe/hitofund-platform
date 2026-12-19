# Módulo 02 · Compilación, pruebas y despliegue en Sepolia

## 1. Estado y versión de los contratos

Esta guía y las pruebas se prepararon el 16/12/2026 sobre `develop` (`9b383b5`) con las copias entregadas por el Estudiante 1. Los contratos ya están en `develop` (`91b46b5`). Se compararon los tres archivos oficiales con las copias originales: no presentan diferencias de texto al ignorar los finales de línea. Los SHA-256 siguientes identifican los bytes de las copias originales:

| Archivo provisional | SHA-256 |
|---|---|
| `HitoFundToken.sol` | `584f66732157c123c84820bfb4840f004da895fda9cd67284742c142e8bede3b` |
| `HitoFund.sol` | `3baef82f3649bfa0eddb3812cff565fe43639af304a15fb853cfe5ca8712a57f` |
| `HitoFundTypes.sol` | `5fe23d8c4110834a63d6d9b062cf3bd9f1fe51530c147e55db0494e543495994` |

`tests/token/HitoFundToken_test.sol` y `tests/token/CuentaPruebaToken.sol` dependen de `contracts/token/HitoFundToken.sol`. Los demás contratos están en `contracts/core/HitoFund.sol` y `contracts/core/HitoFundTypes.sol`. Cargar los contratos del repositorio en un workspace independiente de Remix siguiendo la sección 4. Los SHA-256 pueden variar si Git convierte los finales de línea. Antes de desplegar, repetir las comprobaciones sobre el commit exacto acordado por el equipo.

**Actualización posterior (`fix/02-nombre-token`):** el nombre del token cambió a `HitoFund Sol de Prueba`. Se mantienen el símbolo `htPEN`, los 6 decimales, el faucet y los permisos. Los SHA-256 corresponden a las copias originales. El nuevo resultado de las pruebas en Remix se registra en la sección 5 y el despliegue verificado en Sepolia se registra en la sección 9.

## 2. Revisión del token publicado

| Elemento | Hallazgo de la lectura del código |
|---|---|
| Metadatos | `HitoFund Sol de Prueba`, símbolo `htPEN`, 6 decimales (según el contrato desplegado). |
| Suministro | Empieza en cero. `1 htPEN = 1_000_000` unidades mínimas. |
| Faucet | Emite `5_000_000_000` unidades mínimas (5,000 htPEN). Cada dirección tiene su propio `ultimoFaucet`. |
| Espera | El primer uso está permitido y el siguiente se permite desde `ultimoFaucet + 86400` segundos inclusive, según `block.timestamp`. `proximoFaucet` devuelve cero si nunca se usó. |
| Mint | `onlyOwner` restringe la emisión administrativa al propietario. Rechaza un monto cero. El constructor asigna el propietario a la cuenta que despliega. |
| Permisos | `faucet` es público. `transferOwnership` y `renounceOwnership` se heredan de `Ownable`. |
| Eventos | Un faucet exitoso emite `Transfer` desde la dirección cero y `FaucetUsado(cuenta, monto)`. `mint` emite `Transfer`, `approve` emite `Approval` y las transferencias emiten `Transfer`. En OpenZeppelin 5.4.0, reducir el allowance mediante `transferFrom` omite `Approval`. El cambio de propietario emite `OwnershipTransferred`. |

Riesgos y decisiones para el equipo:

- El faucet limita el uso por dirección, por lo que una persona con varias billeteras puede obtener más tokens. Tampoco hay un tope global de suministro ni de emisión administrativa. Es importante acordar si esto es aceptable para la demostración sin dinero real.
- El propietario puede emitir cualquier monto positivo dentro del rango disponible del ERC-20. Perder la cuenta propietaria o renunciar al permiso impide continuar con el `mint` administrativo. El faucet público sigue disponible.
- El cálculo del plazo depende de la hora de bloque. La condición `ultimoFaucet == 0` distingue el primer uso y asume un timestamp distinto de cero en Sepolia.
- El permiso ERC-20 es reutilizable hasta agotar el allowance. Se debe aprobar solamente el importe necesario para cada aporte. Sustituir una autorización existente mientras alguien puede gastarla conlleva el riesgo habitual de cambio de allowance de ERC-20.
- No se observaron llamadas externas en la lógica propia de `faucet` y `mint`. La sección 5 registra el resultado de las pruebas unitarias del token y las comprobaciones adicionales pendientes.

Referencias: [ERC20 v5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/token/ERC20/ERC20.sol), [Ownable v5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/access/Ownable.sol), [EIP-20](https://eips.ethereum.org/EIPS/eip-20).

## 3. Configuración de compilación

| Parámetro | Valor |
|---|---|
| Solidity | `0.8.30+commit.73712a01` |
| OpenZeppelin Contracts | `5.4.0` |
| Optimizer | Activado |
| Runs | `200` |
| EVM version | `shanghai` |
| Via IR | Desactivado (`false`) |

Los contratos publicados declaran `pragma solidity ^0.8.20`. En el tag oficial de OpenZeppelin 5.4.0, `ERC20`, `Ownable`, `SafeERC20` y `ReentrancyGuard` declaran `^0.8.20`. Solidity 0.8.30 satisface esos rangos. `shanghai` fija un objetivo compatible con Sepolia y evita depender del objetivo predeterminado del compilador.

La captura de Remix de HitoFund muestra compilación exitosa con solc `0.8.30`, EVM `shanghai`, optimizador activado a `200` runs y Via IR desactivado. **El optimizador con 200 runs es obligatorio para HitoFund**: antes de activarlo, el Estudiante 2 reportó una advertencia por 27 633 bytes (límite de 24 576); con esa configuración la advertencia desapareció. El tamaño del código de ejecución desplegado es de 15 489 bytes; la verificación de los parámetros de compilación en Sepolia se registra en la sección 9.

Fuentes: [Solidity 0.8.30](https://github.com/ethereum/solidity/releases/tag/v0.8.30), [opciones del compilador 0.8.30](https://docs.soliditylang.org/en/v0.8.30/using-the-compiler.html), [OpenZeppelin 5.4.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.4.0).

## 4. Preparar Remix y compilar

1. Abrir [Remix IDE](https://remix.ethereum.org/) en el navegador y crear un workspace vacío desde File Explorer. Usar un nombre como `HitoFund-pruebas` y desactivar Auto compile mientras se prepara.
2. Crear las carpetas y cargar los archivos del repositorio conservando la estructura siguiente. Los archivos quedan en Remix. No se necesita Remixd ni npm en el proyecto.

   ```text
   HitoFund-pruebas/
     contracts/
       token/HitoFundToken.sol
       core/HitoFund.sol
       core/HitoFundTypes.sol
     tests/
       token/HitoFundToken_test.sol
       token/CuentaPruebaToken.sol
   ```

3. Abrir Solidity Compiler. Elegir `0.8.30+commit.73712a01` en el selector de versiones. En Advanced Configurations seleccionar el uso de un archivo de configuración (`Use configuration file`). Crear/seleccionar un archivo JSON de configuración en ese workspace. Usar este contenido:

   ```json
   {
     "language": "Solidity",
     "settings": {
       "optimizer": { "enabled": true, "runs": 200 },
       "evmVersion": "shanghai",
       "viaIR": false,
       "remappings": ["@openzeppelin/contracts/=@openzeppelin/contracts@5.4.0/"],
       "outputSelection": {
         "*": {
           "": ["ast"],
           "*": ["abi", "metadata", "devdoc", "userdoc", "storageLayout", "evm.bytecode", "evm.deployedBytecode", "evm.methodIdentifiers", "evm.gasEstimates", "evm.legacyAssembly", "evm.assembly"]
         }
       }
     }
   }
   ```

   El remapping redirige los imports existentes de OpenZeppelin hacia el paquete con versión exacta. Remix obtiene las dependencias desde su resolvedor y las conserva en `.deps`. No es necesario editar los imports de HitoFund. Seleccionar el archivo `HitoFundToken.sol` y pulsar Compile. Si la versión de Remix no aplica el remapping del JSON, usar en su lugar un archivo `remappings.txt` en la raíz del workspace con la única línea `@openzeppelin/contracts/=@openzeppelin/contracts@5.4.0/` y quitar el campo `remappings` del JSON. Comprobar el resultado como indica el siguiente paso.

4. Comprobar en File Explorer (`.deps`, habilitar mostrar archivos ocultos si es necesario) y en Compilation Details → Metadata → `sources` que las fuentes de OpenZeppelin corresponden a `@openzeppelin/contracts@5.4.0/`. En `settings` verificar el remapping, optimizador, EVM y que Via IR esté desactivado (un campo `viaIR` ausente equivale a false). Si Remix descarga otra versión o da un error de importación, detenerse y revisar la configuración. No continuar con imports sin versión resuelta.
5. Seleccionar `contracts/core/HitoFund.sol`, compilar con la misma configuración y seleccionar `HitoFund` en el desplegable Contract. `HitoFundTypes.sol` se resuelve por el import relativo desde la misma carpeta.
6. Registrar la versión efectiva y los mensajes de ambos resultados. Si hay errores, conservar el texto completo y compartirlo con el responsable correspondiente. La selección de un compilador compatible con el pragma por sí sola no demuestra que el código compile.

Referencias: [Solidity Compiler de Remix](https://remix-ide.readthedocs.io/en/latest/compile.html), [imports con versión](https://remix-ide.readthedocs.io/en/latest/import.html), [remappings en Remix](https://remix-ide.readthedocs.io/en/latest/foundry.html), [resolución de imports de Solidity](https://docs.soliditylang.org/en/v0.8.30/path-resolution.html).

## 5. Ejecutar las pruebas del token

1. En Plugin Manager activar **Solidity Unit Testing**.
2. En el directorio de pruebas seleccionar `/tests/token` (desde la raíz del workspace). El complemento usa el contexto de compilación de Solidity Compiler. Mantener la configuración de la sección 4 y verificar que los imports resuelvan la misma versión.
3. Seleccionar únicamente `HitoFundToken_test.sol` y pulsar **Run**. `remix_tests.sol` lo proporciona el plugin y `CuentaPruebaToken.sol` es un contrato auxiliar. El plugin ejecuta los casos en su entorno de pruebas, sin MetaMask ni Sepolia.
4. Guardar la captura del resultado completo. Se prepararon 12 funciones de prueba, cada una con su propio token y dos cuentas auxiliares recién creadas mediante `beforeEach`. El contrato de pruebas es el owner porque es quien ejecuta `new HitoFundToken()`.

**Resultado capturado en Remix:** `tests/token/HitoFundToken_test.sol`, 12 aprobadas, 0 fallidas, tiempo 0,56 s. La captura muestra el resultado agregado; no identifica el commit, dependencia resuelta ni el detalle individual de cada ejecución. La tabla enumera los casos del archivo del repositorio.

**Resultado posterior al cambio de nombre, según la nueva captura de Remix:** `tests/token/HitoFundToken_test.sol`, 12 aprobadas, 0 fallidas, tiempo 0,45 s. La captura muestra el resultado agregado y el caso de `transferFrom` sin allowance suficiente como aprobado. El Estudiante 2 indica que la ejecución corresponde al token renombrado a `HitoFund Sol de Prueba`. La captura por sí sola no muestra el nombre del token, el commit, la configuración de compilación, la versión resuelta de OpenZeppelin ni el detalle de los demás casos. El resultado anterior corresponde al token con el nombre `HitoFund Peso`.

| Caso | Comprobación del archivo de prueba |
|---|---|
| `testMetadatosYDecimales` | Nombre, símbolo y 6 decimales. |
| `testSuministroInicialYOwner` | Suministro y saldos iniciales cero, owner correcto. |
| `testMintAutorizado` | Emisión y saldos correctos. |
| `testMintNoAutorizado` | Error de permisos y suministro intacto. |
| `testMintDeCero` | Reversión por monto cero. |
| `testFaucetYPlazoRegistrado` | Un faucet real, saldo, suministro, constantes y próximo uso. |
| `testSegundoFaucetInmediatoRechazado` | Reversión de la segunda llamada y estado intacto. |
| `testFaucetIndependientePorCuenta` | Las dos cuentas pueden recibir sus propios 5,000 htPEN. |
| `testTransferenciaYConservacionDeSuministro` | Transferencia de 1.5 htPEN y conservación del suministro. |
| `testTransferenciaSinSaldo` | Reversión por saldo insuficiente. |
| `testAllowanceYTransferFrom` | Autorización exacta, reemplazo, gasto y saldo restante. |
| `testTransferFromSinAllowanceSuficiente` | Reversión con balances y allowance intactos. |

### Comprobaciones adicionales en Remix VM

Solidity Unit Testing no ofrece en su interfaz normal un control del timestamp ni acceso directo a los logs de la transacción desde otro contrato Solidity. Las pruebas verifican el intervalo configurado, la fecha calculada y el rechazo inmediato. El uso exitoso tras transcurrir las 24 horas y los eventos requieren comprobaciones adicionales.

- En Deploy & Run elegir una **Remix VM**, seleccionar `HitoFundToken` compilado y desplegar una instancia desechable sin ETH de prueba pública. Seleccionar una cuenta, ejecutar `faucet` y abrir el recibo de la transacción en la terminal. Verificar `Transfer` (origen cero, destinatario y cantidad) y `FaucetUsado` (cuenta y `5_000_000_000`). Con la cuenta propietaria, ejecutar `mint` por un importe positivo y comprobar `Transfer`. Usar `approve` y `transfer` para comprobar `Approval` y `Transfer`, respectivamente.
- Para confirmar la espera completa, conservar esa misma instancia y la cuenta usada, registrar `ultimoFaucet` y `proximoFaucet`, esperar hasta alcanzar 24 horas reales y ejecutar otra transacción (para que haya un bloque con timestamp actualizado). Consultar `puedeUsarFaucet`, ejecutar `faucet` con la misma cuenta y revisar que el saldo y suministro incrementen en otros 5,000 htPEN. Hacerlo en una instancia persistente que no se reinicie. También puede verificarse más adelante en Sepolia, con el token de prueba desplegado y confirmación del responsable.
- El límite exacto de 86399/86400 segundos puede comprobarse en otro entorno de desarrollo que permita fijar el timestamp del bloque siguiente. Durante esta tarea esa técnica y la espera completa quedan pendientes.

Fuente: [Solidity Unit Testing de Remix](https://remix-ide.readthedocs.io/en/latest/unittesting.html) y [ejemplos oficiales](https://remix-ide.readthedocs.io/en/latest/unittesting_examples.html).

## 6. Medir el tamaño de HitoFund antes del despliegue

Ethereum permite como máximo 24,576 bytes de código de ejecución por contrato ([EIP-170](https://eips.ethereum.org/EIPS/eip-170)). Se reportaron 27 633 bytes sin optimizador; al activar el optimizador a 200 runs desapareció la advertencia. La captura confirma la configuración optimizada y la compilación, pero no contiene una medición exacta. Antes del despliegue medir `evm.deployedBytecode.object` (bytecode de ejecución), distinto del bytecode utilizado para crear el contrato (`evm.bytecode.object`).

1. Compilar `HitoFund.sol` y seleccionar el contrato `HitoFund` en Solidity Compiler.
2. Abrir **Compilation Details** y localizar `Deployed Bytecode` o `Runtime Bytecode`. También se puede obtener `evm.deployedBytecode.object` del JSON de compilación generado en el workspace (activar la generación de artefactos si no aparecen).
3. Copiar la cadena hexadecimal completa del campo `object`. En PowerShell, pegarla en la variable de este ejemplo, reemplazando el marcador antes de ejecutar:

   ```powershell
   $codigoEjecucion = '<PEGAR_BYTECODE_DE_EJECUCION>'
   $hexEjecucion = ($codigoEjecucion -replace '^0[xX]', '') -replace '\s', ''
   if ($hexEjecucion -notmatch '^[0-9a-fA-F]+$' -or $hexEjecucion.Length % 2 -ne 0) {
       throw 'Bytecode hexadecimal incompleto o invalido'
   }
   $tamanoEjecucion = $hexEjecucion.Length / 2
   $tamanoEjecucion
   $tamanoEjecucion -le 24576
   ```

4. El primer resultado es la cantidad real de bytes y el segundo debe ser `True`. Revisar también la advertencia del compilador sobre tamaño. Registrar el resultado y el margen disponible (`24576 - $tamanoEjecucion`). Si excede el límite, consultar con el Estudiante 1 antes de cambiar configuración o contrato. Toda configuración distinta requiere recompilar y repetir las pruebas.

## 7. Procedimiento de despliegue en Sepolia

Los contratos oficiales ya están desplegados y verificados (sección 9). Se conserva el procedimiento para documentar cómo se despliegan. Se necesita MetaMask configurada en Sepolia (`chain ID 11155111` / `0xaa36a7`) con SepoliaETH de prueba para el gas. Las operaciones son firmadas por el dueño de la billetera.

1. Abrir la versión oficial acordada de `HitoFundToken.sol` en Remix y compilarla con la configuración definitiva. En Deploy & Run seleccionar **Browser Extension** (en versiones anteriores, `Injected Provider - MetaMask`), elegir MetaMask y comprobar cuenta y red tanto en Remix como en la extensión.
2. Elegir `HitoFundToken`, dejar Value en 0 y pulsar Deploy. El constructor no recibe argumentos. Confirmar en MetaMask y esperar el recibo exitoso. Guardar dirección y bloque de despliegue del token.
3. Abrir la instancia desplegada y consultar `name`, `symbol`, `decimals`, `owner` y `totalSupply`. El propietario debe ser la cuenta que desplegó. En un token recién creado, antes de cualquier emisión, el suministro esperado es cero.
4. Compilar `HitoFund.sol` con la misma configuración. Elegir `HitoFund` en Deploy & Run, introducir como `direccionToken` la dirección real del token recién desplegado en Sepolia y dejar Value en 0. Confirmar y guardar su dirección y bloque de despliegue.
5. Consultar `token()` en `HitoFund` y comparar exactamente la dirección devuelta con la del token. Consultar `totalProyectos()` (esperado 0 inmediatamente después del despliegue) y `MAX_HITOS()` (esperado 10 en el contrato publicado).

Fuente: [Deploy & Run de Remix](https://remix-ide.readthedocs.io/en/latest/run.html).

## 8. Verificar en Etherscan y conservar datos

1. Activar **Contract Verification** en Remix desde Plugin Manager y usar la pestaña de verificación. Seleccionar Sepolia, la dirección y el contrato exactos que se desplegaron. Mantener las fuentes, el compilador, los remappings y el resto de ajustes originales.
2. Para el token no hay argumentos. Para HitoFund introducir la dirección del token original como argumento `direccionToken`. Seleccionar Etherscan. Si el servicio requiere una API key, su propietario puede configurarla directamente en Remix Settings o en Contract Verification Settings, sin guardarla en el repositorio.
3. Pulsar Verify. Comprobar el resultado en el explorador de Sepolia [sepolia.etherscan.io](https://sepolia.etherscan.io/), abriendo la dirección del contrato y su pestaña Contract. Debe aparecer el código verificado. Si falla, conservar el mensaje de error y comprobar primero fuentes, ajustes y argumentos de despliegue.
4. Guardar por separado los datos de **cada** contrato para integrar el adaptador blockchain.

| Dato | Cómo obtenerlo cuando se despliegue |
|---|---|
| Dirección de contrato | Recibo de la creación y Etherscan. |
| Bloque de despliegue | Número de bloque de la transacción de creación (útil para buscar eventos). |
| Hash de la transacción | Recibo de Remix o Etherscan. |
| ABI completo | Solidity Compiler → seleccionar contrato → ABI / Compilation Details. |
| Red | Sepolia, chain ID 11155111. |
| Configuración | Versión completa del compilador, versión OpenZeppelin, optimizador, runs, EVM, Via IR y remappings; conservar metadata y el input JSON de compilación si está disponible. |
| Código fuente | Commit exacto del repositorio utilizado para el despliegue, ruta del archivo y dependencias. |
| Constructor | Token sin argumentos; HitoFund con la dirección de ese token. |
| Tamaño de ejecución | Medición de la sección 6. |
| Verificación | Enlace a la dirección verificada en Etherscan. |

Referencias: [Contract Verification de Remix](https://remix-ide.readthedocs.io/en/latest/contract_verification.html) y [verificación mediante Remix de Etherscan](https://docs.etherscan.io/contract-verification/verify-with-remix).

## 9. Despliegue oficial y comprobaciones

Despliegue comunicado desde `develop` en Ethereum Sepolia, chain ID `11155111` (`0xaa36a7`). El 19/12/2026 se comprobaron los dos contratos mediante el RPC público `https://ethereum-sepolia-rpc.publicnode.com` y sus páginas de Etherscan.

| Contrato | Dirección | Bloque | Transacción de despliegue |
|---|---|---:|---|
| HitoFundToken | [`0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f`](https://sepolia.etherscan.io/address/0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f#code) | 12369819 | [`0x18fe08fbfd876cc1680035d587716f06b86ed1c0f0129bff7ab060b5cc969271`](https://sepolia.etherscan.io/tx/0x18fe08fbfd876cc1680035d587716f06b86ed1c0f0129bff7ab060b5cc969271) |
| HitoFund | [`0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572`](https://sepolia.etherscan.io/address/0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572#code) | 12369853 | [`0x9b060b8d299453b703590bb6b4604e7b143189d645b2996ac5eff4b66777114f`](https://sepolia.etherscan.io/tx/0x9b060b8d299453b703590bb6b4604e7b143189d645b2996ac5eff4b66777114f) |

Los dos recibos (`eth_getTransactionReceipt`) tienen estado `0x1` y coinciden con las direcciones, bloques y transacciones indicados. Ambos despliegues se realizaron desde `0xc5A0a4E4CdB6d4dDA76763FB32b4BA21c7A7b0E8`.

| Lectura RPC | Resultado |
|---|---|
| `eth_chainId` | `11155111` |
| `eth_getCode(token)` | 2 807 bytes de código de ejecución |
| `eth_getCode(hitoFund)` | 15 489 bytes de código de ejecución |
| `HitoFund.token()` | `0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f` |
| `HitoFundToken.name()` | `HitoFund Sol de Prueba` |
| `HitoFundToken.symbol()` | `htPEN` |
| `HitoFundToken.decimals()` | `6` |
| `HitoFundToken.owner()` | `0xc5A0a4E4CdB6d4dDA76763FB32b4BA21c7A7b0E8` |

Las lecturas se hicieron con `eth_getCode` y `eth_call` en `latest` (la altura de cadena consultada fue 12369932). Las dos páginas de Etherscan muestran verificación **Exact Match**, Solidity `v0.8.30+commit.73712a01`, optimizador activado con 200 runs y EVM `shanghai`. La dependencia de despliegue comunicada es OpenZeppelin `5.4.0`. El commit exacto usado al compilar en Remix queda por registrar. La integración parte del commit `a45df8c` de `develop`.

En `frontend/config/contratos.js` se registran ambas direcciones y `bloqueDespliegue = 12369819`, desde el despliegue más antiguo para abarcar los eventos del token y de HitoFund. El modo predeterminado sigue siendo `mock` en `frontend/config/modo.js`.

### Prueba de lectura pública y regresión (19/12/2026)

Con un servidor HTTP estático en la raíz y Edge sin MetaMask, se importó `crearApi` de `frontend/shared/api/index.js` y se creó `crearApi('blockchain')` temporalmente en el navegador. `obtenerCuenta()` devolvió `null`, `listarProyectos()` devolvió `[]` y `obtenerHistorial()` devolvió `[]`. No había proyectos ni eventos del historial de la interfaz en el momento de prueba. Se observaron únicamente llamadas `eth_chainId`, `eth_getCode`, `eth_call`, `eth_blockNumber` y `eth_getLogs`. El `api` predeterminado seguía en `mock`.

- `node --test`: 128 pruebas, 127 aprobadas, 0 fallidas y 1 TODO preexistente (`Rechazar un hito sin motivo debería fallar`).
- `tests/blockchain/index.html`: 60/60 aprobadas.
- `tests/blockchain/billetera.html`: 18/18 aprobadas.

### Pendientes y pruebas anteriores

- Contratos publicados y comparados con las copias previas; coinciden al ignorar los finales de línea.
- Capturas del Estudiante 2: 12 pruebas de token aprobadas, 0 fallidas (0,56 s) y HitoFund compilado con Solidity 0.8.30 y optimizador de 200 runs.
- Nueva captura de Remix aportada tras el cambio de nombre: 12 pruebas aprobadas, 0 fallidas (0,45 s).
- El 19/12/2026 se recorrieron los flujos de ejecución completa y cancelación con reembolso usando MetaMask. Se contrastaron los eventos y recibos reales de ambos proyectos. Véase el [registro de pruebas reales](02-pruebas-sepolia.md).
- Pendientes: vencimientos de plazos, rechazo del encargo, segundo faucet después de las 24 horas y sus límites, conservar el input JSON de compilación y los ABI completos.
- Acordar con el equipo las reglas de cancelación y los vencimientos de revisión. La [guía de prueba manual](02-blockchain.md#11-prueba-manual-en-sepolia-con-metamask) describe las pantallas disponibles.

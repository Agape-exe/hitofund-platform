# Pruebas de HitoFund.sol en Remix

## Resultado registrado

Ejecutadas por el Estudiante 2 en Remix IDE 2.6.21, con Solidity Unit Testing. Según las capturas:

| Archivo | Aprobadas | Fallidas | Tiempo |
|---|---:|---:|---:|
| `HitoFundFlujo_test.sol` | 11 | 0 | 1.80 s |
| `HitoFundReembolsos_test.sol` | 8 | 0 | 1.56 s |

La captura de **Solidity Compiler** muestra `0.8.30+commit.73712a01`, EVM `shanghai`, optimizador activado con 200 ejecuciones, Via IR desactivado y sin archivo de configuración. Quien las ejecutó indica que fijó OpenZeppelin con `remappings.txt`; las capturas no muestran la versión de OpenZeppelin.

## Archivos

| Archivo | Qué contiene | Casos |
|---|---|---:|
| `HitoFundFlujo_test.sol` | Creación, aceptación, financiación, evidencias y revisión. | 11 |
| `HitoFundReembolsos_test.sol` | Cancelación y reembolsos. | 8 |
| `BaseHitoFund.sol` | Montaje y cuentas auxiliares (no es una prueba). | - |

## Pasos para repetirlas

1. En [Remix IDE](https://remix.ethereum.org/) crea un workspace vacío y desactiva Auto compile.
2. Carga estos archivos respetando las carpetas:

   ```text
   contracts/token/HitoFundToken.sol
   contracts/core/HitoFund.sol
   contracts/core/HitoFundTypes.sol
   tests/core/BaseHitoFund.sol
   tests/core/HitoFundFlujo_test.sol
   tests/core/HitoFundReembolsos_test.sol
   ```

3. En **Solidity Compiler** elige `0.8.30+commit.73712a01` y, en Advanced Configurations, **Use configuration file** con este contenido:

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
           "*": ["abi", "metadata", "evm.bytecode", "evm.deployedBytecode", "evm.methodIdentifiers"]
         }
       }
     }
   }
   ```

   Si Remix no aplica el remapping del JSON, crea `remappings.txt` en la raíz con la línea `@openzeppelin/contracts/=@openzeppelin/contracts@5.4.0/`.

4. En **Plugin Manager** activa **Solidity Unit Testing**, escribe `tests/core` como directorio de pruebas, selecciona los dos archivos `_test.sol` y pulsa **Run**. No se usa MetaMask ni Sepolia.
5. Guarda una captura con el número de casos aprobados y fallidos, y el compilador usado. Si algo no compila o falla, copia el mensaje completo.

## Lo que no cubren

Remix Unit Testing no permite adelantar el reloj, así que no se prueban los plazos vencidos (aceptación, financiación, entrega y revisión). Esos casos se prueban con el simulador en `tests/e2e/`, que replica las reglas del contrato pero no es el contrato. Tampoco se comprueban los eventos.

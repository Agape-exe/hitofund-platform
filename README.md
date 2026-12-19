# HitoFund

Aplicación descentralizada (DApp) de financiamiento por hitos en **Ethereum Sepolia**. Los aportes quedan custodiados en un contrato y se liberan al ejecutor hito por hito, solo cuando un verificador independiente aprueba cada avance. Si el proyecto se detiene, cada aportante recupera su parte del saldo no pagado.

Es un proyecto universitario: el token (`htPEN`) y el SepoliaETH son de prueba y no tienen valor real.

## Roles y flujo

| Rol | Qué hace |
|---|---|
| Ejecutor | Publica el proyecto con su meta y de 1 a 10 hitos, y presenta la evidencia de cada uno. |
| Verificador | Acepta o rechaza el encargo y aprueba o rechaza cada entrega. |
| Financiador | Aporta htPEN y recupera su saldo si el proyecto falla o se cancela. |

1. El ejecutor publica el proyecto. Queda **esperando verificador**.
2. El verificador acepta y se abre la **financiación**.
3. Los financiadores aportan hasta completar la meta, y el proyecto pasa a **ejecución**.
4. El ejecutor presenta la evidencia del hito actual; el verificador la aprueba (se paga el hito) o la rechaza con un motivo (se puede reenviar).
5. Con todos los hitos aprobados, el proyecto queda **completado**.

Si no se llega a la meta a tiempo, el proyecto queda **fallido** y se devuelve todo. El ejecutor puede **cancelar** mientras no haya una revisión vigente; el verificador o un financiador, solo si venció el plazo de entrega o de revisión de un hito. Las reglas completas están en [docs/modules/01-smart-contract.md](docs/modules/01-smart-contract.md).

## Requisitos

- Un navegador actualizado.
- Un servidor local de archivos estáticos: [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer) de Visual Studio Code. Las páginas usan módulos ES y no funcionan abiertas como archivo.
- En modo blockchain (el predeterminado): internet (ethers v6 se carga desde un CDN). Para firmar transacciones, además, la extensión [MetaMask](https://metamask.io/) en Sepolia y SepoliaETH para el gas.
- Solo para las pruebas automáticas: [Node.js](https://nodejs.org/) 22 o superior.
- Solo para publicar un proyecto real: [GitHub CLI](https://cli.github.com/) o una cuenta de GitHub para crear Gists.

No hay dependencias que instalar, compilación ni backend.

## Cómo ejecutar

1. Clona el repositorio y abre su carpeta raíz en Visual Studio Code.
2. Haz clic derecho en `index.html` (en la raíz) y elige **Open with Live Server**.
3. Se abre `http://127.0.0.1:5500/index.html`, que redirige a `frontend/index.html`.

## Modo mock y modo blockchain

El modo se elige en [frontend/config/modo.js](frontend/config/modo.js):

```js
export const MODO = 'blockchain';  // MetaMask y contratos en Sepolia
export const MODO = 'mock';        // datos simulados en el navegador
```

Deja una sola de las dos líneas y recarga la página.

- **`blockchain`** (predeterminado): el catálogo se puede consultar sin MetaMask, con un RPC público; para firmar hay que conectar MetaMask en Sepolia. Los htPEN de prueba se piden en el formulario de aporte (5 000 cada 24 horas).
- **`mock`**: no necesita MetaMask. Elige la cuenta en la cabecera. El panel **Modo simulación** permite adelantar el tiempo, simular otra red y reiniciar los datos de ejemplo, que se guardan en el navegador.

### Volver a modo mock

En `frontend/config/modo.js` cambia la línea a `export const MODO = 'mock';` y recarga la página. Es un cambio local para desarrollar o hacer una demostración sin Sepolia: antes de publicar, déjalo en `'blockchain'`.

### Publicar los metadatos de un proyecto

El JSON con la descripción y los criterios va en un Gist, porque desde Google Drive el navegador no puede leerlo:

1. En **Crear Proyecto**, genera y descarga `hitofund-metadata.json`. No lo abras ni lo edites.
2. Ejecuta `gh gist create hitofund-metadata.json` en la carpeta de la descarga.
3. Abre el Gist, pulsa **Raw** y pega esa URL (`https://gist.githubusercontent.com/...`).

Las evidencias de los hitos sí se comparten por Google Drive. Cualquiera que tenga los enlaces puede leerlos: usa solo datos ficticios.

## Contratos en Sepolia

| Contrato | Dirección |
|---|---|
| HitoFund | [`0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572`](https://sepolia.etherscan.io/address/0xfbe48fb32a04aa7bd0c1eebf58d5256a749fa572) |
| HitoFundToken (htPEN) | [`0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f`](https://sepolia.etherscan.io/address/0xb1ec85d9d298562bdd0bf8113d59ab3c3531621f) |

Compilados con Solidity 0.8.30, optimizador de 200 ejecuciones, EVM `shanghai` y OpenZeppelin 5.4.0. El despliegue se describe en [docs/modules/02-despliegue.md](docs/modules/02-despliegue.md).

## Pruebas

```bash
node --test tests/*/*.mjs
```

- **Navegador:** con Live Server, abre `tests/blockchain/index.html` y `tests/blockchain/billetera.html`.
- **Contratos:** se ejecutan en Remix; los pasos están en [tests/core/README.md](tests/core/README.md) (HitoFund) y en [docs/modules/02-despliegue.md](docs/modules/02-despliegue.md) (token).
- **Resultados:** qué se probó, cómo y qué falta, en [docs/testing/resultados.md](docs/testing/resultados.md).

## Estructura

```text
index.html            redirige a frontend/index.html
contracts/            HitoFund.sol, HitoFundTypes.sol y HitoFundToken.sol
frontend/
  index.html          portada
  catalog/            catálogo y detalle de proyectos
  funder/             aportes y reembolsos
  executor/           publicación de proyectos y evidencias
  verifier/           encargos, revisión e historial
  wallet/             página de prueba de la billetera
  config/             modo y direcciones de los contratos
  shared/             API común, adaptadores (mock y blockchain), navegación y estilos
tests/                pruebas por módulo, integrales (e2e) y de contratos
docs/                 documentación por módulo, auditorías y resultados de pruebas
```

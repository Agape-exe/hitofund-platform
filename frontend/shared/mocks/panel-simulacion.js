// @ts-check
/**
 * HitoFund · panel flotante del modo simulación.
 *
 * Se monta solo (desde shared/api/index.js) en cualquier página que use la interfaz en
 * modo mock. Deja claro que los datos son ficticios y permite cambiar de cuenta,
 * conectar/desconectar, adelantar el tiempo, simular otra red y reiniciar los datos.
 * Para no mostrarlo en una página: <meta name="hitofund-panel" content="off">.
 *
 * @module shared/mocks/panel-simulacion
 */

import { formatearFecha, acortarDireccion } from '../api/formato.js';
import { RED_ESPERADA } from '../api/contrato.js';

const CLAVE_PLEGADO = 'hitofund:panel-plegado';
const ESTILOS = `
.hf-sim{position:fixed;right:12px;bottom:12px;z-index:2147483000;font:13px/1.4 system-ui,sans-serif;
  color:#1f1f1f;background:#fff8e1;border:2px dashed #e0a100;border-radius:10px;box-shadow:0 4px 16px #0003;
  width:290px;max-width:calc(100vw - 24px)}
.hf-sim *{box-sizing:border-box;font:inherit}
.hf-sim__cab{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;
  background:#e0a100;color:#1f1f1f;font-weight:700;border-radius:7px 7px 0 0;cursor:pointer;user-select:none}
.hf-sim--plegado .hf-sim__cab{border-radius:7px}
.hf-sim--plegado .hf-sim__cuerpo{display:none}
.hf-sim__cuerpo{padding:8px 10px;display:grid;gap:8px}
.hf-sim__fila{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.hf-sim__etq{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#6b5600;width:100%}
.hf-sim select{flex:1;min-width:0;padding:3px}
.hf-sim button{padding:3px 8px;border:1px solid #b88400;background:#fff;border-radius:5px;cursor:pointer}
.hf-sim button:hover{background:#ffeeb3}
.hf-sim__peligro{border-color:#b3261e!important;color:#b3261e}
.hf-sim__aviso{font-size:11px;color:#6b5600}
.hf-sim__mal{color:#b3261e;font-weight:700}
`;

/**
 * @param {import('../api/interfaz.js').HitoFundApi} api
 */
export function montarPanelSimulacion(api) {
  if (!api.simulacion || typeof document === 'undefined') return;
  if (document.querySelector('meta[name="hitofund-panel"][content="off"]')) return;
  if (document.querySelector('.hf-sim')) return;
  const sim = api.simulacion;

  const estilo = document.createElement('style');
  estilo.textContent = ESTILOS;
  document.head.append(estilo);

  const panel = document.createElement('aside');
  panel.className = 'hf-sim';
  panel.setAttribute('aria-label', 'Panel del modo simulación');
  panel.innerHTML = `
    <div class="hf-sim__cab" role="button" tabindex="0" title="Plegar o desplegar">
      <span>MODO SIMULACIÓN</span><span data-flecha>▾</span>
    </div>
    <div class="hf-sim__cuerpo">
      <div class="hf-sim__aviso">Datos ficticios: no hay MetaMask, red ni tokens reales.</div>
      <div class="hf-sim__fila">
        <span class="hf-sim__etq">Cuenta (como en MetaMask)</span>
        <select data-cuenta></select>
        <button type="button" data-conectar></button>
      </div>
      <div class="hf-sim__fila">
        <span class="hf-sim__etq">Hora simulada</span>
        <span data-hora style="width:100%"></span>
        <button type="button" data-avanzar="3600">+1 h</button>
        <button type="button" data-avanzar="86400">+1 d</button>
        <button type="button" data-avanzar="604800">+7 d</button>
      </div>
      <div class="hf-sim__fila">
        <span class="hf-sim__etq">Red</span>
        <span data-red style="flex:1"></span>
        <button type="button" data-cambiar-red></button>
      </div>
      <div class="hf-sim__fila">
        <button type="button" class="hf-sim__peligro" data-reiniciar>Reiniciar datos de ejemplo</button>
      </div>
    </div>`;
  document.body.append(panel);

  const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (panel.querySelector(sel));
  const selectCuenta = /** @type {HTMLSelectElement} */ ($('[data-cuenta]'));

  const fijarPlegado = (/** @type {boolean} */ plegado) => {
    panel.classList.toggle('hf-sim--plegado', plegado);
    $('[data-flecha]').textContent = plegado ? '▸' : '▾';
    localStorage.setItem(CLAVE_PLEGADO, plegado ? '1' : '0');
  };
  fijarPlegado(localStorage.getItem(CLAVE_PLEGADO) === '1');
  const cabecera = $('.hf-sim__cab');
  cabecera.addEventListener('click', () => fijarPlegado(!panel.classList.contains('hf-sim--plegado')));
  cabecera.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cabecera.click(); }
  });

  /** Ejecuta una acción del panel mostrando cualquier error. */
  const accion = (/** @type {() => Promise<unknown>} */ fn) => fn().catch((error) => {
    console.error('[HitoFund mock]', error);
    alert(error?.mensaje ?? String(error));
  });

  /** La hora no se puede leer con otra red: se indica en vez de fallar. */
  const textoHora = () => api.obtenerTiempo().then(formatearFecha).catch((error) => {
    if (error?.codigo === 'RED_INCORRECTA') return 'No disponible en otra red';
    throw error;
  });

  async function refrescar() {
    const [cuentas, conectada, red, hora] = await Promise.all([
      sim.listarCuentas(), api.obtenerCuenta(), api.obtenerRed(), textoHora(),
    ]);
    selectCuenta.innerHTML = cuentas
      .map((c) => `<option value="${c.direccion}">${c.nombre} · ${acortarDireccion(c.direccion)}</option>`)
      .join('');
    selectCuenta.value = (cuentas.find((c) => c.activa) ?? cuentas[0]).direccion;
    $('[data-conectar]').textContent = conectada ? 'Desconectar' : 'Conectar';
    $('[data-hora]').textContent = hora;
    $('[data-red]').innerHTML = red.esCorrecta ? `${red.nombre} ✓` : `<span class="hf-sim__mal">${red.nombre}</span>`;
    $('[data-cambiar-red]').textContent = red.esCorrecta ? 'Simular otra red' : 'Volver a Sepolia';
  }

  selectCuenta.addEventListener('change', () => accion(async () => {
    await sim.cambiarCuenta(selectCuenta.value);
    await refrescar();
  }));
  $('[data-conectar]').addEventListener('click', () => accion(async () => {
    if (await api.obtenerCuenta()) await api.desconectar();
    else await api.conectar();
    await refrescar();
  }));
  panel.querySelectorAll('[data-avanzar]').forEach((b) => b.addEventListener('click', () => accion(async () => {
    await sim.adelantarTiempo(Number(/** @type {HTMLElement} */ (b).dataset.avanzar));
    await refrescar();
  })));
  $('[data-cambiar-red]').addEventListener('click', () => accion(async () => {
    const red = await api.obtenerRed();
    if (red.esCorrecta) await sim.simularRed(1); // 1 = Ethereum Mainnet: cualquier red que no sea Sepolia
    else await sim.simularRed(RED_ESPERADA.chainId);
    await refrescar();
  }));
  $('[data-reiniciar]').addEventListener('click', () => accion(async () => {
    if (!confirm('¿Borrar todos los datos simulados y volver a los proyectos de ejemplo?')) return;
    await sim.reiniciar();
    await refrescar();
  }));

  api.escuchar('cuenta', () => { refrescar(); });
  api.escuchar('red', () => { refrescar(); });
  api.escuchar('datos', () => { refrescar(); });
  setInterval(() => {
    textoHora().then((h) => { $('[data-hora]').textContent = h; });
  }, 30_000);
  refrescar();
}

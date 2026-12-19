// @ts-check
/**
 * Mini ejecutor de pruebas para el navegador (sin npm ni dependencias).
 * Uso: grupo('...', () => { prueba('...', async () => { igual(a, b); }) }); ejecutar();
 */

/** @type {{grupo: string, nombre: string, fn: () => unknown}[]} */
const pruebas = [];
let grupoActual = '';

/** @param {string} nombre @param {() => void} fn */
export function grupo(nombre, fn) {
  grupoActual = nombre;
  fn();
  grupoActual = '';
}

/** @param {string} nombre @param {() => unknown} fn */
export function prueba(nombre, fn) {
  pruebas.push({ grupo: grupoActual, nombre, fn });
}

/** Texto comparable de cualquier valor (incluye bigint). @param {unknown} v */
function texto(v) {
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? `${x}n` : x));
}

/** @param {unknown} real @param {unknown} esperado @param {string} [mensaje] */
export function igual(real, esperado, mensaje = '') {
  const iguales = typeof real === 'object' || typeof esperado === 'object'
    ? texto(real) === texto(esperado)
    : Object.is(real, esperado);
  if (!iguales) {
    throw new Error(`${mensaje ? mensaje + ': ' : ''}se esperaba ${texto(esperado)} y se obtuvo ${texto(real)}`);
  }
}

/** @param {unknown} valor @param {string} [mensaje] */
export function verdadero(valor, mensaje = 'se esperaba verdadero') {
  if (!valor) throw new Error(mensaje);
}

/**
 * Espera que la promesa falle con un HitoFundError del código indicado.
 * @param {Promise<unknown> | (() => unknown)} accion
 * @param {string} codigo
 * @param {string} [mensaje]
 */
export async function falla(accion, codigo, mensaje = '') {
  try {
    await (typeof accion === 'function' ? accion() : accion);
  } catch (/** @type {any} */ error) {
    if (error?.codigo !== codigo) {
      throw new Error(`${mensaje ? mensaje + ': ' : ''}se esperaba el error ${codigo} y llegó ${error?.codigo ?? error}`);
    }
    return error;
  }
  throw new Error(`${mensaje ? mensaje + ': ' : ''}se esperaba el error ${codigo} y no falló`);
}

/**
 * Ejecuta todas las pruebas en orden y muestra el resultado en la página.
 * El resumen queda también en window.resultadosPruebas.
 */
export async function ejecutar() {
  const lista = /** @type {HTMLElement} */ (document.getElementById('resultados'));
  const resumen = /** @type {HTMLElement} */ (document.getElementById('resumen'));
  const resultados = [];
  let ultimoGrupo = null;
  const inicio = performance.now();

  for (const p of pruebas) {
    if (p.grupo !== ultimoGrupo) {
      ultimoGrupo = p.grupo;
      const h = document.createElement('h2');
      h.textContent = p.grupo;
      lista.append(h);
    }
    const item = document.createElement('div');
    item.className = 'prueba';
    let error = null;
    try {
      await p.fn();
    } catch (e) {
      error = e;
    }
    const ok = error === null;
    resultados.push({ grupo: p.grupo, nombre: p.nombre, ok, error: ok ? null : String(/** @type {any} */ (error)?.message ?? error) });
    item.classList.add(ok ? 'ok' : 'mal');
    item.innerHTML = `<span class="marca">${ok ? '✔' : '✘'}</span> <span></span>`;
    /** @type {HTMLElement} */ (item.lastElementChild).textContent = p.nombre;
    if (!ok) {
      const det = document.createElement('pre');
      det.textContent = String(/** @type {any} */ (error)?.stack ?? error);
      item.append(det);
      console.error(`✘ ${p.grupo} › ${p.nombre}`, error);
    }
    lista.append(item);
  }

  const fallidas = resultados.filter((r) => !r.ok).length;
  const ms = Math.round(performance.now() - inicio);
  resumen.className = fallidas ? 'mal' : 'ok';
  resumen.textContent = fallidas
    ? `${fallidas} de ${resultados.length} pruebas fallaron (${ms} ms)`
    : `${resultados.length} de ${resultados.length} pruebas pasaron (${ms} ms)`;
  const salida = { total: resultados.length, pasaron: resultados.length - fallidas, fallaron: fallidas, ms, resultados };
  /** @type {any} */ (window).resultadosPruebas = salida;
  return salida;
}

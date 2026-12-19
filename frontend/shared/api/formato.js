// @ts-check
/**
 * HitoFund · utilidades de formato. Nunca usan punto flotante para montos.
 *
 * @module shared/api/formato
 */

import { TOKEN, DECIMALES_ETH, FORMATO_HASH, FORMATO_DIRECCION } from './contrato.js';
import { errorPropio } from './errores.js';

/**
 * Convierte un monto escrito por el usuario a unidades mínimas (bigint).
 * Acepta un texto como "1500", "1500.5" o "0.000001" (punto decimal, sin separador de miles),
 * o una cantidad ENTERA de tokens como bigint (1500n) o `number` entero seguro (1500).
 * Lanza FORMATO_INVALIDO si el texto no es válido o tiene más decimales de los permitidos.
 *
 * @example aUnidades('1500.5') // 1500500000n
 * @param {string|bigint|number} valor
 * @param {number} [decimales] Por defecto, los del token htPEN (6).
 * @returns {bigint}
 */
export function aUnidades(valor, decimales = TOKEN.decimales) {
  if (typeof valor === 'bigint') return valor * 10n ** BigInt(decimales);
  if (typeof valor === 'number') {
    if (!Number.isSafeInteger(valor)) throw errorPropio('FORMATO_INVALIDO', `"${valor}" no es un entero seguro; escribe el monto como texto`);
    return BigInt(valor) * 10n ** BigInt(decimales);
  }
  if (typeof valor !== 'string') throw errorPropio('FORMATO_INVALIDO', 'el monto debe ser texto');
  const texto = valor.trim();
  const m = /^(\d+)(?:\.(\d*))?$/.exec(texto);
  if (!m) throw errorPropio('FORMATO_INVALIDO', `"${valor}" no es un monto válido (usa punto decimal y sin separador de miles)`);
  const entero = m[1];
  const fraccion = m[2] ?? '';
  if (fraccion.length > decimales) throw errorPropio('FORMATO_INVALIDO', `máximo ${decimales} decimales`);
  return BigInt(entero) * 10n ** BigInt(decimales) + BigInt(fraccion.padEnd(decimales, '0') || '0');
}

/**
 * Formatea unidades mínimas como texto legible: 1500500000n → "1,500.50 htPEN".
 * @param {bigint} unidades
 * @param {object} [opciones]
 * @param {number} [opciones.decimales]     Decimales del token (6 para htPEN).
 * @param {number} [opciones.minDecimales]  Decimales mínimos a mostrar (2).
 * @param {number} [opciones.maxDecimales]  Decimales máximos a mostrar (igual a `decimales`).
 * @param {string|false} [opciones.simbolo] Símbolo a añadir ('htPEN'); false para omitirlo.
 */
export function formatearMonto(unidades, opciones = {}) {
  const { decimales = TOKEN.decimales, minDecimales = 2, simbolo = TOKEN.simbolo } = opciones;
  const maxDecimales = opciones.maxDecimales ?? decimales;
  if (typeof unidades !== 'bigint') throw errorPropio('FORMATO_INVALIDO', 'formatearMonto espera un bigint');
  const negativo = unidades < 0n;
  const abs = negativo ? -unidades : unidades;
  const base = 10n ** BigInt(decimales);
  let entero = abs / base;
  let fraccion = (abs % base).toString().padStart(decimales, '0');
  if (maxDecimales < decimales) {
    // Trunca (no redondea) para no mostrar más de lo que existe.
    fraccion = fraccion.slice(0, maxDecimales);
  }
  fraccion = fraccion.replace(/0+$/, '');
  if (fraccion.length < minDecimales) fraccion = fraccion.padEnd(Math.min(minDecimales, Math.max(maxDecimales, 0)), '0');
  const enteroTexto = entero.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const numero = `${negativo ? '-' : ''}${enteroTexto}${fraccion ? '.' + fraccion : ''}`;
  return simbolo ? `${numero} ${simbolo}` : numero;
}

/**
 * Formatea wei como ETH: 500000000000000000n → "0.5 SepoliaETH".
 * @param {bigint} wei
 */
export function formatearEth(wei) {
  return formatearMonto(wei, { decimales: DECIMALES_ETH, minDecimales: 1, maxDecimales: 4, simbolo: 'SepoliaETH' });
}

/** @param {unknown} direccion */
export function esDireccionValida(direccion) {
  return typeof direccion === 'string' && FORMATO_DIRECCION.test(direccion);
}

/**
 * Dirección en minúsculas (la interfaz siempre devuelve direcciones en minúsculas).
 * @param {string} direccion
 */
export function normalizarDireccion(direccion) {
  if (!esDireccionValida(direccion)) throw errorPropio('FORMATO_INVALIDO', `"${direccion}" no es una dirección (0x + 40 hexadecimales)`);
  return direccion.toLowerCase();
}

/**
 * Compara direcciones sin importar mayúsculas.
 * @param {string|null|undefined} a
 * @param {string|null|undefined} b
 */
export function mismaDireccion(a, b) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

/**
 * 0x1234567890abcdef... → "0x1234…cdef"
 * @param {string} direccion
 */
export function acortarDireccion(direccion) {
  if (typeof direccion !== 'string' || direccion.length < 12) return String(direccion);
  return `${direccion.slice(0, 6)}…${direccion.slice(-4)}`;
}

/**
 * ¿Es un bytes32 válido? Formato: "0x" + 64 caracteres hexadecimales.
 * @param {unknown} hash
 */
export function esHashValido(hash) {
  return typeof hash === 'string' && FORMATO_HASH.test(hash);
}

/**
 * Hash en minúsculas; lanza FORMATO_INVALIDO si no es un bytes32.
 * @param {string} hash
 */
export function normalizarHash(hash) {
  if (!esHashValido(hash)) throw errorPropio('FORMATO_INVALIDO', 'el hash debe ser 0x seguido de 64 caracteres hexadecimales');
  return hash.toLowerCase();
}

/**
 * Compara dos hashes bytes32 sin importar mayúsculas.
 * @param {string} a
 * @param {string} b
 */
export function mismoHash(a, b) {
  return esHashValido(a) && esHashValido(b) && a.toLowerCase() === b.toLowerCase();
}

/**
 * Fecha unix (segundos) → texto local de Perú.
 * @param {number} segundos
 */
export function formatearFecha(segundos) {
  if (!segundos) return '—';
  return new Date(segundos * 1000).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Duración en segundos → "2 d 3 h", "45 min".
 * @param {number} segundos
 */
export function formatearDuracion(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const min = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return min > 0 ? `${h} h ${min} min` : `${h} h`;
  if (min > 0) return `${min} min`;
  return `${s} s`;
}

/** Segundos en unidades comunes, para escribir plazos. */
export const SEGUNDOS = Object.freeze({ minuto: 60, hora: 3600, dia: 86400, semana: 604800 });

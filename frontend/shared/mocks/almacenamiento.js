// @ts-check
/**
 * HitoFund · persistencia del modo simulación.
 *
 * Guarda el estado en localStorage para que sobreviva al pasar de una pantalla a otra.
 * JSON no admite bigint, así que cada bigint se guarda como {"$bigint": "123"}.
 *
 * @module shared/mocks/almacenamiento
 */

/** Clave de localStorage. El estado guardado incluye `version` (ver VERSION_DATOS). */
export const CLAVE_ALMACENAMIENTO = 'hitofund:mock';

/**
 * @typedef {object} Almacenamiento
 * @property {() => string|null} leer
 * @property {(texto: string) => void} escribir
 * @property {() => void} borrar
 * @property {(fn: () => void) => void} [alCambiarEnOtraPestana]
 */

/** @param {unknown} valor */
export function serializar(valor) {
  return JSON.stringify(valor, (_clave, v) => (typeof v === 'bigint' ? { $bigint: v.toString() } : v));
}

/** @param {string} texto */
export function deserializar(texto) {
  return JSON.parse(texto, (_clave, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.$bigint === 'string' && Object.keys(v).length === 1) {
      return BigInt(v.$bigint);
    }
    return v;
  });
}

/**
 * localStorage del navegador.
 * @param {string} [clave]
 * @returns {Almacenamiento}
 */
export function almacenamientoLocal(clave = CLAVE_ALMACENAMIENTO) {
  return {
    leer: () => localStorage.getItem(clave),
    escribir: (texto) => localStorage.setItem(clave, texto),
    borrar: () => localStorage.removeItem(clave),
    alCambiarEnOtraPestana(fn) {
      window.addEventListener('storage', (evento) => {
        if (evento.key === clave) fn();
      });
    },
  };
}

/**
 * Almacenamiento en memoria (para pruebas: no toca localStorage).
 * @param {string|null} [inicial]
 * @returns {Almacenamiento}
 */
export function almacenamientoEnMemoria(inicial = null) {
  let texto = inicial;
  return {
    leer: () => texto,
    escribir: (t) => { texto = t; },
    borrar: () => { texto = null; },
  };
}

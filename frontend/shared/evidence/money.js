/**
 * Utilidades monetarias exactas para HitoFund (6 decimales, token htPEN).
 * Regla obligatoria: NO utilizar números de punto flotante para representar dinero.
 * Toda aritmética se realiza con BigInt en unidades mínimas (1 htPEN = 1_000_000).
 */

export const TOKEN_DECIMALES = 6;
export const TOKEN_FACTOR = 1_000_000n;
export const TOKEN_SIMBOLO = "htPEN";

/**
 * Convierte una cadena decimal (ej. "2400", "800.50", "0.250000") a unidades mínimas BigInt.
 * Rechaza negativos, vacíos, notación científica o más de 6 decimales.
 *
 * @param {string|number|bigint} valor
 * @returns {bigint}
 */
export function parsearMontoToken(valor) {
    if (typeof valor === "bigint") {
        if (valor < 0n) throw new Error("El monto no puede ser negativo.");
        return valor;
    }
    if (typeof valor === "number") {
        throw new Error("El monto debe ingresarse como texto o BigInt para evitar errores de precisión.");
    }

    const texto = String(valor ?? "").trim();
    if (!texto) {
        throw new Error("El monto es obligatorio.");
    }

    const tieneComa = texto.includes(",");
    const patronConComas = /^\d{1,3}(,\d{3})+(\.\d+)?$/;
    const patronSinComas = /^\d+(\.\d+)?$/;

    if (tieneComa && !patronConComas.test(texto)) {
        throw new Error("Agrupación de miles inválida. Usa comas cada 3 dígitos (ej. 2,400 o 1,250,000.50) y punto para decimales.");
    }
    if (!tieneComa && !patronSinComas.test(texto)) {
        throw new Error("Formato de monto inválido. Usa solo dígitos y punto decimal (ej. 800 o 800.50).");
    }

    const limpio = tieneComa ? texto.replace(/,/g, "") : texto;
    const [enteroStr, decimalStr = ""] = limpio.split(".");
    if (decimalStr.length > TOKEN_DECIMALES) {
        throw new Error(`El monto no puede tener más de ${TOKEN_DECIMALES} decimales.`);
    }

    const decimalPad = decimalStr.padEnd(TOKEN_DECIMALES, "0");
    return BigInt(enteroStr) * TOKEN_FACTOR + BigInt(decimalPad);
}

/**
 * Intenta parsear un monto devolviendo null si es inválido (útil para validaciones en vivo).
 * @param {string|number|bigint} valor
 * @returns {bigint|null}
 */
export function intentarParsearMontoToken(valor) {
    try {
        return parsearMontoToken(valor);
    } catch {
        return null;
    }
}

/**
 * Convierte unidades mínimas BigInt (o string entero) a cadena decimal sin pérdida de precisión.
 * @param {bigint|string} unidades
 * @returns {string}
 */
export function unidadesADecimal(unidades) {
    const val = BigInt(unidades ?? 0);
    const negativo = val < 0n;
    const abs = negativo ? -val : val;
    const entero = abs / TOKEN_FACTOR;
    const frac = abs % TOKEN_FACTOR;
    const fracStr = frac.toString().padStart(TOKEN_DECIMALES, "0").replace(/0+$/, "");
    const base = fracStr.length > 0 ? `${entero.toString()}.${fracStr}` : entero.toString();
    return negativo ? `-${base}` : base;
}

/**
 * Formatea unidades mínimas para mostrar en UI (ej. "2,400 htPEN" o "800.50 htPEN").
 * @param {bigint|string} unidades
 * @param {{ incluirSimbolo?: boolean }} [opciones]
 * @returns {string}
 */
export function formatearMontoToken(unidades, opciones = {}) {
    const { incluirSimbolo = true } = opciones;
    const decimal = unidadesADecimal(unidades);
    const negativo = decimal.startsWith("-");
    const limpio = negativo ? decimal.slice(1) : decimal;
    const [ent, frac] = limpio.split(".");
    const entFormateado = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const numero = `${negativo ? "-" : ""}${entFormateado}${frac ? `.${frac}` : ""}`;
    return incluirSimbolo ? `${numero} ${TOKEN_SIMBOLO}` : numero;
}

/**
 * Suma un arreglo de montos en unidades mínimas BigInt.
 * @param {Array<bigint|string>} montos
 * @returns {bigint}
 */
export function sumarMontos(montos) {
    return (montos || []).reduce((acc, m) => acc + BigInt(m ?? 0), 0n);
}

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

    const texto = String(valor ?? "").trim().replace(/,/g, "");
    if (!texto) {
        throw new Error("El monto es obligatorio.");
    }
    if (!/^\d+(\.\d+)?$/.test(texto)) {
        throw new Error("Formato de monto inválido. Usa solo dígitos y punto decimal (ej. 800 o 800.50).");
    }

    const [enteroStr, decimalStr = ""] = texto.split(".");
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

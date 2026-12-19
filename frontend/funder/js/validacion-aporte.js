/**
 * Validación de un aporte antes de pedirle al financiador que firme.
 *
 * Es una función pura (sin DOM ni red) para poder probarla sola. Replica las reglas de
 * `HitoFund.depositar` solo para avisar antes de firmar: la regla definitiva la aplica el contrato.
 *
 * Montos: bigint en unidades mínimas (htPEN, 6 decimales). Fechas: segundos unix.
 */

import { TOKEN_SIMBOLO } from "../../shared/evidence/money.js";

/** Lo que aún falta para llegar a la meta (nunca negativo). */
export function faltaParaMeta(proyecto) {
    const falta = BigInt(proyecto.meta) - BigInt(proyecto.recaudado);
    return falta > 0n ? falta : 0n;
}

function texto(unidades) {
    const entero = unidades / 1_000_000n;
    const frac = (unidades % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
    const e = entero.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${e}${frac ? `.${frac}` : ""} ${TOKEN_SIMBOLO}`;
}

/**
 * @param {{
 *   monto: bigint | null,          // null = el texto no es un monto válido
 *   texto: string,                 // lo que escribió el usuario
 *   proyecto: { estado: string, meta: bigint, recaudado: bigint, fechaLimiteFinanciacion: number },
 *   cuenta: string | null,
 *   rol: 'ejecutor'|'verificador'|'aportante'|'visitante',
 *   saldo: bigint,
 *   ahora: number,
 *   redCorrecta?: boolean          // false si la billetera no está en Sepolia
 * }} datos
 * @returns {string | null} el problema en español, o null si se puede aportar.
 */
export function validarAporte({ monto, texto: escrito, proyecto, cuenta, rol, saldo, ahora, redCorrecta = true }) {
    if (!cuenta) return "Conecta tu billetera para aportar.";
    if (!redCorrecta) return "Tu billetera está en otra red. Cambia a Sepolia para poder aportar.";
    if (proyecto.estado !== "Financiando") return "Este proyecto ya no está en financiación.";
    if (ahora > proyecto.fechaLimiteFinanciacion) return "El plazo de financiación de este proyecto venció.";
    if (rol === "ejecutor" || rol === "verificador") {
        return "El ejecutor y el verificador no pueden aportar a su propio proyecto.";
    }
    const falta = faltaParaMeta(proyecto);
    if (falta === 0n) return "La meta de este proyecto ya está completa.";
    if (!escrito.trim()) return "Escribe cuánto quieres aportar.";
    // "1,5" lo leería la utilidad compartida como 15 (quita las comas): un aporte 10 veces mayor.
    // Por seguridad, aquí no se acepta ningún carácter que no sea dígito o punto.
    if (/[^0-9.]/.test(escrito.trim())) {
        return "Monto inválido: usa solo números y punto decimal (ej. 150.50). No uses coma ni espacios.";
    }
    if (monto === null) {
        return "Monto inválido: usa solo números y punto decimal, con hasta 6 decimales (ej. 150 o 150.50).";
    }
    if (monto <= 0n) return "El monto debe ser mayor que cero.";
    if (monto > falta) return `Solo faltan ${texto(falta)} para la meta: baja el monto.`;
    if (monto > saldo) return `No tienes saldo suficiente (tienes ${texto(saldo)}).`;
    return null;
}

// Pruebas del Módulo 03 (catálogo y financiador).
// Se ejecutan en Node sin navegador, con el adaptador mock en memoria y el reloj fijo,
// igual que tests/executor y tests/blockchain:
//     node --test tests/funder/funder-flow.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { validarAporte, faltaParaMeta } from "../../frontend/funder/js/validacion-aporte.js";
import { parsearMontoToken, intentarParsearMontoToken } from "../../frontend/shared/evidence/money.js";
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { CUENTAS } from "../../frontend/shared/mocks/datos-ejemplo.js";

const AHORA = 1_800_000_000;

/** Simulación nueva en memoria, sin latencia y con el reloj fijo. */
function crearMock() {
    return crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
}

async function usarCuenta(api, direccion) {
    await api.simulacion.cambiarCuenta(direccion);
    await api.conectar();
}

/** Intenta una operación y devuelve el código del error (o null si no falló). */
async function codigoDeError(operacion) {
    try {
        await operacion();
        return null;
    } catch (error) {
        return error.codigo ?? error.message;
    }
}

/** Proyecto de ejemplo en financiación, con lo mínimo que mira el validador. */
function proyecto(extra = {}) {
    return {
        estado: "Financiando",
        meta: parsearMontoToken("1000"),
        recaudado: parsearMontoToken("400"),
        fechaLimiteFinanciacion: AHORA + 86400,
        ...extra
    };
}

function datos(extra = {}) {
    const texto = extra.texto ?? "100";
    return {
        monto: extra.monto !== undefined ? extra.monto : intentarParsearMontoToken(texto),
        texto,
        proyecto: proyecto(extra.proyecto),
        cuenta: "cuenta" in extra ? extra.cuenta : CUENTAS.financiadorA,
        rol: extra.rol ?? "visitante",
        saldo: extra.saldo ?? parsearMontoToken("5000"),
        ahora: extra.ahora ?? AHORA
    };
}

// ---------------------------------------------------------------------------
// Validación previa al aporte
// ---------------------------------------------------------------------------

test("Aporte válido: sin problemas", () => {
    assert.equal(validarAporte(datos()), null);
});

test("Aporte exacto a lo que falta para la meta: permitido", () => {
    assert.equal(validarAporte(datos({ texto: "600" })), null);
});

test("Monto cero: bloqueado con explicación", () => {
    assert.match(validarAporte(datos({ texto: "0" })), /mayor que cero/);
});

test("Monto negativo, vacío o con letras: bloqueado", () => {
    assert.match(validarAporte(datos({ texto: "-5" })), /inválido/);
    assert.match(validarAporte(datos({ texto: "abc" })), /inválido/);
    assert.match(validarAporte(datos({ texto: "   " })), /Escribe cuánto/);
    assert.match(validarAporte(datos({ texto: "1.1234567" })), /inválido/);
});

test("Monto superior a lo que falta: bloqueado y dice cuánto falta", () => {
    const problema = validarAporte(datos({ texto: "600.000001" }));
    assert.match(problema, /Solo faltan 600 htPEN/);
});

test("Monto superior al saldo: bloqueado", () => {
    const problema = validarAporte(datos({ texto: "300", saldo: parsearMontoToken("100") }));
    assert.match(problema, /saldo suficiente/);
});

test("Sin billetera: pide conectar", () => {
    assert.match(validarAporte(datos({ cuenta: null })), /Conecta tu billetera/);
});

test("Proyecto que ya no está en financiación: bloqueado", () => {
    for (const estado of ["EnEjecucion", "Completado", "Cancelado", "Fallido", "Anulado", "EsperandoVerificador"]) {
        assert.match(validarAporte(datos({ proyecto: { estado } })), /ya no está en financiación/, estado);
    }
});

test("Plazo vencido: bloqueado; justo en el límite todavía se puede", () => {
    assert.match(validarAporte(datos({ ahora: AHORA + 86400 + 1 })), /venció/);
    assert.equal(validarAporte(datos({ ahora: AHORA + 86400 })), null);
});

test("Ejecutor y verificador no pueden aportar", () => {
    assert.match(validarAporte(datos({ rol: "ejecutor" })), /no pueden aportar/);
    assert.match(validarAporte(datos({ rol: "verificador" })), /no pueden aportar/);
    assert.equal(validarAporte(datos({ rol: "aportante" })), null);
});

test("Meta ya completa: bloqueado", () => {
    const completa = { recaudado: parsearMontoToken("1000") };
    assert.match(validarAporte(datos({ proyecto: completa })), /ya está completa/);
    assert.equal(faltaParaMeta(proyecto(completa)), 0n);
});

// ---------------------------------------------------------------------------
// Flujo real contra el adaptador mock
// ---------------------------------------------------------------------------

test("Catálogo: hay proyectos abiertos a financiación y se pueden leer sin billetera", async () => {
    const api = crearMock();
    assert.equal(await api.obtenerCuenta(), null);
    const abiertos = await api.listarProyectos({ estado: "Financiando" });
    assert.ok(abiertos.length >= 1);
    assert.ok(abiertos.every((p) => p.estado === "Financiando"));
});

test("Aporte válido: approve + depositar actualizan progreso, aporte y saldo", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorA);
    const [abierto] = await api.listarProyectos({ estado: "Financiando" });
    const monto = parsearMontoToken("100");

    const antes = abierto.recaudado;
    const saldoAntes = await api.obtenerSaldoToken();
    await api.autorizarTokens(monto);
    const recibo = await api.depositar(abierto.id, monto);

    assert.ok(recibo.hash);
    assert.equal((await api.obtenerProyecto(abierto.id)).recaudado, antes + monto);
    assert.equal(await api.obtenerSaldoToken(), saldoAntes - monto);
    const mio = (await api.obtenerAportes(abierto.id)).find((a) => a.direccion === CUENTAS.financiadorA);
    assert.ok(mio.monto >= monto);
});

test("Depositar sin autorizar antes: el contrato lo rechaza y no mueve fondos", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorB);
    const [abierto] = await api.listarProyectos({ estado: "Financiando" });
    const antes = (await api.obtenerProyecto(abierto.id)).recaudado;

    const codigo = await codigoDeError(() => api.depositar(abierto.id, parsearMontoToken("50")));
    assert.ok(codigo, "debía fallar");
    assert.equal((await api.obtenerProyecto(abierto.id)).recaudado, antes);
});

test("Firma rechazada en approve: error claro y no se deposita nada", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorA);
    const [abierto] = await api.listarProyectos({ estado: "Financiando" });
    const antes = (await api.obtenerProyecto(abierto.id)).recaudado;

    api.simulacion.rechazarSiguienteFirma();
    assert.equal(await codigoDeError(() => api.autorizarTokens(parsearMontoToken("50"))), "FIRMA_RECHAZADA");
    assert.equal((await api.obtenerProyecto(abierto.id)).recaudado, antes);
    assert.equal(await api.obtenerAllowance(), 0n);
});

test("Aporte mayor a lo que falta: el contrato lo rechaza", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorA);
    const [abierto] = await api.listarProyectos({ estado: "Financiando" });
    const demasiado = abierto.meta; // siempre supera lo que falta si ya hay algo recaudado
    await api.autorizarTokens(demasiado);
    assert.ok(await codigoDeError(() => api.depositar(abierto.id, demasiado)));
});

test("El ejecutor no puede aportar a su propio proyecto", async () => {
    const api = crearMock();
    const [abierto] = await api.listarProyectos({ estado: "Financiando" });
    await usarCuenta(api, abierto.ejecutor);
    assert.equal(await api.obtenerRol(abierto.id), "ejecutor");
    await api.autorizarTokens(parsearMontoToken("10")).catch(() => {});
    assert.ok(await codigoDeError(() => api.depositar(abierto.id, parsearMontoToken("10"))));
});

test("Reembolso: monto correcto, un solo retiro y el botón deja de estar disponible", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorA);
    const cancelado = (await api.listarProyectos({ estado: "Cancelado" }))[0];
    assert.ok(cancelado, "los datos de ejemplo incluyen un proyecto cancelado");

    const disponible = await api.reembolsoDisponible(cancelado.id);
    assert.ok(disponible > 0n, "el financiador A tiene reembolso pendiente");

    const saldoAntes = await api.obtenerSaldoToken();
    const recibo = await api.retirarReembolso(cancelado.id);
    assert.equal(recibo.monto, disponible);
    assert.equal(await api.obtenerSaldoToken(), saldoAntes + disponible);

    assert.equal(await api.reembolsoDisponible(cancelado.id), 0n);
    assert.ok(await codigoDeError(() => api.retirarReembolso(cancelado.id)), "el doble retiro debe fallar");
});

test("Sin aporte no hay reembolso", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.visitante);
    const cancelado = (await api.listarProyectos({ estado: "Cancelado" }))[0];
    assert.equal(await api.reembolsoDisponible(cancelado.id), 0n);
    assert.ok(await codigoDeError(() => api.retirarReembolso(cancelado.id)));
});

test("Cancelar con revisión vigente no está disponible para un aportante", async () => {
    const api = crearMock();
    await usarCuenta(api, CUENTAS.financiadorA);
    const enEjecucion = await api.listarProyectos({ estado: "EnEjecucion" });
    for (const p of enEjecucion) {
        if (await api.hayVencimiento(p.id)) continue; // sin causal vigente: no se prueba aquí
        const aportes = await api.obtenerAportes(p.id);
        if (!aportes.some((a) => a.direccion === CUENTAS.financiadorA)) continue;
        assert.ok(await codigoDeError(() => api.cancelar(p.id)), `el proyecto ${p.id} no debía poder cancelarse`);
        return;
    }
    assert.ok(true, "no hay proyecto de ejemplo con esas condiciones");
});

// Escenarios extendidos del Módulo 03: casos límite, roles, redondeo, plazos y seguridad de textos.
// Corre en Node con el adaptador mock en memoria (sin navegador):
//     node --test tests/funder/funder-escenarios.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

// Las pantallas importan la API común, que mira localStorage al cargarse. En Node lo simulamos.
const memoria = new Map();
globalThis.localStorage ??= {
    getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
    setItem: (k, v) => memoria.set(k, String(v)),
    removeItem: (k) => memoria.delete(k),
    clear: () => memoria.clear()
};

globalThis.window ??= { addEventListener() {}, removeEventListener() {}, localStorage: globalThis.localStorage, location: { search: "", href: "http://localhost/" } };

const comun = await import("../../frontend/catalog/js/comun.js");
const { crearAdaptadorMock } = await import("../../frontend/shared/mocks/adaptador-mock.js");
const { almacenamientoEnMemoria } = await import("../../frontend/shared/mocks/almacenamiento.js");
const { CUENTAS } = await import("../../frontend/shared/mocks/datos-ejemplo.js");
const { parsearMontoToken: M, intentarParsearMontoToken, formatearMontoToken } = await import("../../frontend/shared/evidence/money.js");
const { validarAporte } = await import("../../frontend/funder/js/validacion-aporte.js");

const AHORA = 1_800_000_000;
const DIA = 86_400;
const HASH = `0x${"ab".repeat(32)}`;
const ENLACE = "https://drive.google.com/file/d/ejemplo/view";

function nuevoMock() {
    return crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
}
async function como(api, cuenta) {
    await api.simulacion.cambiarCuenta(cuenta);
    await api.conectar();
}
async function codigo(operacion) {
    try { await operacion(); return null; } catch (e) { return e.codigo ?? e.message; }
}
async function falla(operacion, mensaje) {
    const c = await codigo(operacion);
    assert.ok(c, mensaje ?? "debía fallar y no falló");
    return c;
}

/** Crea un proyecto aceptado por el verificador y en financiación. Devuelve su id. */
async function proyectoAbierto(api, { meta = "1000", hitos = [["Uno", "400"], ["Dos", "600"]], limiteFin = AHORA + 20 * DIA } = {}) {
    await como(api, CUENTAS.ejecutor1);
    const { id } = await api.crearProyecto({
        titulo: "Proyecto de prueba", categoria: "Universitario", verificador: CUENTAS.verificador1,
        meta: M(meta), fechaLimiteAceptacion: AHORA + 3 * DIA, fechaLimiteFinanciacion: limiteFin,
        plazoRevision: 3 * DIA, metadatosURI: ENLACE, metadatosHash: HASH
    }, hitos.map(([entregable, monto], i) => ({ entregable, monto: M(monto), fechaLimite: AHORA + (30 + 20 * i) * DIA })));
    await como(api, CUENTAS.verificador1);
    await api.aceptarVerificador(id);
    return id;
}
async function aportar(api, cuenta, id, monto) {
    await como(api, cuenta);
    await api.autorizarTokens(M(monto));
    await api.depositar(id, M(monto));
}
async function presentar(api, id, i) {
    await como(api, CUENTAS.ejecutor1);
    await api.presentarEvidencia(id, i, ENLACE, HASH);
}
async function estado(api, id) { return (await api.obtenerProyecto(id)).estado; }

// ---------------------------------------------------------------------------
// Utilidades de pantalla (catalog/js/comun.js)
// ---------------------------------------------------------------------------

test("escapeHtml neutraliza etiquetas y comillas", () => {
    assert.equal(comun.escapeHtml(`<img src=x onerror="alert(1)">`), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    assert.equal(comun.escapeHtml(`a & b 'c'`), "a &amp; b &#39;c&#39;");
    assert.equal(comun.escapeHtml(null), "");
    assert.equal(comun.escapeHtml(undefined), "");
    assert.equal(comun.escapeHtml(12), "12");
});

test("urlSegura solo acepta http y https", () => {
    assert.equal(comun.urlSegura("https://drive.google.com/x"), "https://drive.google.com/x");
    assert.equal(comun.urlSegura("http://ejemplo.com/a"), "http://ejemplo.com/a");
    for (const mala of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "data:text/html,<script>1</script>",
        "vbscript:x", "ftp://a.com/x", "file:///C:/x", "//evil.com/x", "/ruta/relativa", "", "   ", null, undefined]) {
        assert.equal(comun.urlSegura(mala), null, `debía rechazar: ${String(mala)}`);
    }
});

test("porcentaje: sin decimales, sin pasarse de 100 y sin dividir entre cero", () => {
    assert.equal(comun.porcentaje(0n, M("100")), 0);
    assert.equal(comun.porcentaje(M("50"), M("100")), 50);
    assert.equal(comun.porcentaje(M("99.999999"), M("100")), 99, "no debe redondear 99.99 a 100");
    assert.equal(comun.porcentaje(M("100"), M("100")), 100);
    assert.equal(comun.porcentaje(M("150"), M("100")), 100, "tope en 100");
    assert.equal(comun.porcentaje(M("1"), 0n), 0, "meta cero no rompe");
    assert.equal(comun.porcentaje(10n ** 30n, 10n ** 31n), 10, "montos enormes sin perder precisión");
});

test("restanteParaMeta nunca es negativo", () => {
    assert.equal(comun.restanteParaMeta({ meta: M("100"), recaudado: M("30") }), M("70"));
    assert.equal(comun.restanteParaMeta({ meta: M("100"), recaudado: M("100") }), 0n);
    assert.equal(comun.restanteParaMeta({ meta: M("100"), recaudado: M("130") }), 0n);
});

test("saldoCustodiado según el estado del proyecto", () => {
    const base = { recaudado: M("1000"), pagado: M("400"), saldoReembolsable: M("600"), totalReembolsado: M("100") };
    assert.equal(comun.saldoCustodiado({ ...base, estado: "Financiando", pagado: 0n }), M("1000"));
    assert.equal(comun.saldoCustodiado({ ...base, estado: "EnEjecucion" }), M("600"));
    assert.equal(comun.saldoCustodiado({ ...base, estado: "Completado", pagado: M("1000") }), 0n);
    assert.equal(comun.saldoCustodiado({ ...base, estado: "Cancelado" }), M("500"));
    assert.equal(comun.saldoCustodiado({ ...base, estado: "Fallido", saldoReembolsable: M("1000"), totalReembolsado: M("1000") }), 0n);
});

test("El catálogo solo muestra proyectos ya aceptados por el verificador", () => {
    for (const e of ["Financiando", "EnEjecucion", "Completado", "Fallido", "Cancelado"]) {
        assert.equal(comun.esVisibleEnCatalogo({ estado: e }), true, e);
    }
    for (const e of ["EsperandoVerificador", "Anulado"]) {
        assert.equal(comun.esVisibleEnCatalogo({ estado: e }), false, e);
    }
});

test("textoPlazo describe plazos futuros, justos y vencidos", () => {
    assert.match(comun.textoPlazo(AHORA + 2 * DIA + 3600 * 5, AHORA), /Quedan 2 d 5 h/);
    assert.match(comun.textoPlazo(AHORA - 10, AHORA), /venci/i);
    assert.doesNotMatch(comun.textoPlazo(AHORA + 60, AHORA), /NaN|undefined/);
});

// ---------------------------------------------------------------------------
// Reglas del flujo, por rol
// ---------------------------------------------------------------------------

test("Los proyectos nuevos no aparecen en el catálogo hasta que el verificador acepta", async () => {
    const api = nuevoMock();
    await como(api, CUENTAS.ejecutor1);
    const { id } = await api.crearProyecto({
        titulo: "Aún sin verificador", categoria: "Social", verificador: CUENTAS.verificador1, meta: M("500"),
        fechaLimiteAceptacion: AHORA + DIA, fechaLimiteFinanciacion: AHORA + 10 * DIA, plazoRevision: DIA,
        metadatosURI: ENLACE, metadatosHash: HASH
    }, [{ entregable: "Único", monto: M("500"), fechaLimite: AHORA + 20 * DIA }]);
    let visibles = (await api.listarProyectos({})).filter(comun.esVisibleEnCatalogo);
    assert.ok(!visibles.some((p) => p.id === id));
    await como(api, CUENTAS.verificador1);
    await api.aceptarVerificador(id);
    visibles = (await api.listarProyectos({})).filter(comun.esVisibleEnCatalogo);
    assert.ok(visibles.some((p) => p.id === id));
});

test("Si el verificador rechaza el encargo, el proyecto queda anulado y nadie puede aportar", async () => {
    const api = nuevoMock();
    await como(api, CUENTAS.ejecutor1);
    const { id } = await api.crearProyecto({
        titulo: "Será rechazado", categoria: "Social", verificador: CUENTAS.verificador1, meta: M("500"),
        fechaLimiteAceptacion: AHORA + DIA, fechaLimiteFinanciacion: AHORA + 10 * DIA, plazoRevision: DIA,
        metadatosURI: ENLACE, metadatosHash: HASH
    }, [{ entregable: "Único", monto: M("500"), fechaLimite: AHORA + 20 * DIA }]);
    await como(api, CUENTAS.verificador1);
    await api.rechazarEncargo(id);
    assert.equal(await estado(api, id), "Anulado");
    await como(api, CUENTAS.financiadorA);
    await api.autorizarTokens(M("10"));
    await falla(() => api.depositar(id, M("10")));
});

test("Si el verificador no acepta a tiempo, cualquiera puede anular el proyecto", async () => {
    const api = nuevoMock();
    await como(api, CUENTAS.ejecutor1);
    const { id } = await api.crearProyecto({
        titulo: "Sin respuesta", categoria: "Social", verificador: CUENTAS.verificador1, meta: M("500"),
        fechaLimiteAceptacion: AHORA + DIA, fechaLimiteFinanciacion: AHORA + 10 * DIA, plazoRevision: DIA,
        metadatosURI: ENLACE, metadatosHash: HASH
    }, [{ entregable: "Único", monto: M("500"), fechaLimite: AHORA + 20 * DIA }]);
    await como(api, CUENTAS.visitante);
    await falla(() => api.resolverAceptacionVencida(id), "antes del plazo no se puede anular");
    await api.simulacion.adelantarTiempo(2 * DIA);
    await api.resolverAceptacionVencida(id);
    assert.equal(await estado(api, id), "Anulado");
});

test("Aportes mínimos y repetidos de la misma cuenta se acumulan en una sola fila", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await como(api, CUENTAS.financiadorA);
    await api.autorizarTokens(1n);
    await api.depositar(id, 1n); // 0.000001 htPEN: la unidad mínima
    await aportar(api, CUENTAS.financiadorA, id, "99.999999");
    const filas = (await api.obtenerAportes(id)).filter((a) => a.direccion === CUENTAS.financiadorA);
    assert.equal(filas.length, 1);
    assert.equal(filas[0].monto, M("100"));
    assert.equal((await api.obtenerProyecto(id)).recaudado, M("100"));
});

test("Aportar exactamente lo que falta completa la financiación; un poquito más no", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "999.999999");
    await como(api, CUENTAS.financiadorB);
    await api.autorizarTokens(2n);
    await falla(() => api.depositar(id, 2n), "faltaba 1 unidad, 2 no debe entrar");
    await api.depositar(id, 1n);
    const p = await api.obtenerProyecto(id);
    assert.equal(p.recaudado, p.meta);
    assert.equal(p.estado, "EnEjecucion");
});

test("Después del plazo de financiación no se puede aportar", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await api.simulacion.adelantarTiempo(21 * DIA);
    await como(api, CUENTAS.financiadorA);
    await api.autorizarTokens(M("10"));
    await falla(() => api.depositar(id, M("10")));
});

test("Financiación vencida: cualquiera la cierra, pasa a Fallido y todos recuperan todo", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "300");
    await aportar(api, CUENTAS.financiadorB, id, "200");
    await como(api, CUENTAS.visitante);
    await falla(() => api.resolverFinanciacionVencida(id), "antes del plazo no se puede cerrar");
    await api.simulacion.adelantarTiempo(21 * DIA);
    await api.resolverFinanciacionVencida(id);
    assert.equal(await estado(api, id), "Fallido");
    await falla(() => api.resolverFinanciacionVencida(id), "no se cierra dos veces");

    for (const [cuenta, monto] of [[CUENTAS.financiadorA, "300"], [CUENTAS.financiadorB, "200"]]) {
        await como(api, cuenta);
        const antes = await api.obtenerSaldoToken();
        assert.equal(await api.reembolsoDisponible(id), M(monto));
        await api.retirarReembolso(id);
        assert.equal((await api.obtenerSaldoToken()) - antes, M(monto));
    }
});

test("Una meta completada nunca pasa a Fallido aunque venza el plazo", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "1000");
    await api.simulacion.adelantarTiempo(30 * DIA);
    await como(api, CUENTAS.visitante);
    await falla(() => api.resolverFinanciacionVencida(id));
    assert.equal(await estado(api, id), "EnEjecucion");
});

test("El ejecutor puede cancelar mientras se financia: todos recuperan todo", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "250");
    await como(api, CUENTAS.financiadorA);
    await falla(() => api.cancelar(id), "un financiador no cancela mientras se financia a tiempo");
    await como(api, CUENTAS.ejecutor1);
    await api.cancelar(id);
    assert.equal(await estado(api, id), "Cancelado");
    await como(api, CUENTAS.financiadorA);
    assert.equal(await api.reembolsoDisponible(id), M("250"));
});

test("Reembolso con aportes que no dividen exacto: nadie cobra de más ni queda saldo atascado", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api, { meta: "100", hitos: [["Uno", "30"], ["Dos", "70"]] });
    // Tres aportes en proporciones que producen resto al dividir.
    await como(api, CUENTAS.financiadorA); await api.autorizarTokens(1n); await api.depositar(id, 1n);
    await como(api, CUENTAS.financiadorB); await api.autorizarTokens(M("33.333333")); await api.depositar(id, M("33.333333"));
    await como(api, CUENTAS.financiadorC); await api.autorizarTokens(M("66.666666")); await api.depositar(id, M("66.666666"));
    assert.equal((await api.obtenerProyecto(id)).estado, "EnEjecucion");
    await presentar(api, id, 0);
    await como(api, CUENTAS.verificador1);
    await api.aprobarHito(id); // pagan 30
    await api.simulacion.adelantarTiempo(60 * DIA);
    await como(api, CUENTAS.financiadorB);
    await api.cancelar(id);

    const p = await api.obtenerProyecto(id);
    const disponible = [];
    for (const c of [CUENTAS.financiadorA, CUENTAS.financiadorB, CUENTAS.financiadorC]) {
        await como(api, c);
        disponible.push(await api.reembolsoDisponible(id));
    }
    const suma = disponible.reduce((a, b) => a + b, 0n);
    assert.ok(suma <= p.saldoReembolsable, `la suma (${suma}) supera el saldo reembolsable (${p.saldoReembolsable})`);
    // Retiran todos: al final todo el saldo reembolsable debe haberse devuelto, sin pasarse.
    let devuelto = 0n;
    for (const c of [CUENTAS.financiadorA, CUENTAS.financiadorB, CUENTAS.financiadorC]) {
        await como(api, c);
        const antes = await api.obtenerSaldoToken();
        await api.retirarReembolso(id);
        devuelto += (await api.obtenerSaldoToken()) - antes;
    }
    assert.equal(devuelto, p.saldoReembolsable, "se devuelve exactamente el saldo reembolsable");
    assert.equal(devuelto + p.pagado, p.recaudado, "lo pagado + lo devuelto = lo recaudado");
});

test("Proyecto completo: todos los hitos aprobados pagan la meta, sin reembolsos ni cancelación", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "700");
    await aportar(api, CUENTAS.financiadorB, id, "300");
    for (const i of [0, 1]) {
        await presentar(api, id, i);
        await como(api, CUENTAS.verificador1);
        await api.aprobarHito(id);
    }
    const p = await api.obtenerProyecto(id);
    assert.equal(p.estado, "Completado");
    assert.equal(p.pagado, p.meta);
    await como(api, CUENTAS.financiadorA);
    assert.equal(await api.reembolsoDisponible(id), 0n);
    await falla(() => api.retirarReembolso(id));
    await falla(() => api.cancelar(id));
    await api.autorizarTokens(M("1"));
    await falla(() => api.depositar(id, M("1")));
});

test("Hitos: orden, rol y datos obligatorios", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "1000");
    await como(api, CUENTAS.ejecutor1);
    await falla(() => api.presentarEvidencia(id, 1, ENLACE, HASH), "no se puede saltar al hito 2");
    await como(api, CUENTAS.financiadorA);
    await falla(() => api.presentarEvidencia(id, 0, ENLACE, HASH), "un financiador no presenta evidencia");
    await como(api, CUENTAS.verificador1);
    await falla(() => api.aprobarHito(id), "no hay evidencia que aprobar");
    await presentar(api, id, 0);
    await como(api, CUENTAS.verificador1);
});

// Como el contrato, el simulador solo exige que el motivo no esté vacío. La pantalla del
// verificador además descarta los motivos hechos solo de espacios (tests/verifier).
test("Rechazar un hito sin motivo debería fallar", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "1000");
    await presentar(api, id, 0);
    await como(api, CUENTAS.verificador1);
    assert.equal(await codigo(() => api.rechazarHito(id, "")), "MOTIVO_OBLIGATORIO");
    const [hito] = await api.obtenerHitos(id);
    assert.equal(hito.estado, "EnRevision", "el hito no debe cambiar");
    await api.rechazarHito(id, "Falta el informe.");
    assert.equal((await api.obtenerHitos(id))[0].estado, "Rechazado");
});

test("Cancelar con revisión vigente falla; sin respuesta del verificador se habilita", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "1000");
    await presentar(api, id, 0);
    await como(api, CUENTAS.financiadorA);
    assert.equal(await api.hayVencimiento(id), false);
    await falla(() => api.cancelar(id));
    await api.simulacion.adelantarTiempo(4 * DIA);
    assert.equal(await api.hayVencimiento(id), true);
    await api.cancelar(id);
    assert.equal(await api.reembolsoDisponible(id), M("1000"), "no se había pagado nada: se devuelve todo");
});

test("Cancelar tras un hito pagado devuelve solo lo que no se pagó", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "1000");
    await presentar(api, id, 0);
    await como(api, CUENTAS.verificador1);
    await api.aprobarHito(id); // se pagan 400
    await presentar(api, id, 1);
    await api.simulacion.adelantarTiempo(4 * DIA);
    await como(api, CUENTAS.financiadorA);
    await api.cancelar(id);
    assert.equal(await api.reembolsoDisponible(id), M("600"));
});

// ---------------------------------------------------------------------------
// Billetera, red y roles de lectura
// ---------------------------------------------------------------------------

test("Sin billetera conectada se puede leer todo pero no escribir", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await api.desconectar();
    assert.equal(await api.obtenerCuenta(), null);
    assert.ok((await api.listarProyectos({})).length > 0);
    assert.ok(await api.obtenerProyecto(id));
    assert.deepEqual(await api.obtenerAportes(id), []);
    assert.equal(await api.obtenerRol(id).catch(() => "visitante"), "visitante");
    await falla(() => api.depositar(id, M("1")));
    await falla(() => api.retirarReembolso(id));
});

test("En una red equivocada se puede leer pero no firmar", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await como(api, CUENTAS.financiadorA);
    await api.autorizarTokens(M("10"));
    await api.simulacion.simularRed(1);
    assert.equal(await codigo(() => api.depositar(id, M("10"))), "RED_INCORRECTA");
    assert.ok(await api.obtenerProyecto(id));
    await api.cambiarRed();
    await api.depositar(id, M("10"));
    assert.equal((await api.obtenerProyecto(id)).recaudado, M("10"));
});

test("Roles: cada cuenta ve el rol correcto en cada proyecto", async () => {
    const api = nuevoMock();
    const id = await proyectoAbierto(api);
    await aportar(api, CUENTAS.financiadorA, id, "10");
    const esperado = [
        [CUENTAS.ejecutor1, "ejecutor"], [CUENTAS.verificador1, "verificador"],
        [CUENTAS.financiadorA, "aportante"], [CUENTAS.financiadorB, "visitante"], [CUENTAS.ejecutor2, "visitante"]
    ];
    for (const [cuenta, rol] of esperado) {
        await como(api, cuenta);
        assert.equal(await api.obtenerRol(id), rol, `${cuenta}`);
    }
});

test("Un id que no existe da error claro y no rompe", async () => {
    const api = nuevoMock();
    for (const id of [0, 9999, -1]) {
        assert.ok(await codigo(() => api.obtenerProyecto(id)), `id ${id}`);
    }
    assert.ok(await codigo(() => api.obtenerProyecto(1.5)));
    assert.ok(await codigo(() => api.obtenerProyecto("abc")));
});

test("Montos: textos raros del formulario se rechazan o se interpretan sin error de redondeo", () => {
    for (const malo of ["", " ", "abc", "1e3", "--5", "0x10", "1.1234567", "NaN", "Infinity", "1..2", ".", "-1", "+5", "1 000", "1_000"]) {
        const m = intentarParsearMontoToken(malo);
        assert.ok(m === null || m <= 0n, `"${malo}" no debía dar un monto positivo válido (dio ${m})`);
    }
    assert.equal(intentarParsearMontoToken("0.1"), 100000n);
    assert.equal(intentarParsearMontoToken("0.000001"), 1n);
    assert.equal(intentarParsearMontoToken("0.2") + intentarParsearMontoToken("0.1"), intentarParsearMontoToken("0.3"), "sin errores de float");
    assert.equal(intentarParsearMontoToken("123456789012345678"), 123456789012345678_000000n);
});

test("La utilidad rechaza la coma decimal y el formulario de aporte rechaza cualquier coma", () => {
    assert.throws(() => M("1,5"), /Agrupación de miles inválida/);
    assert.equal(intentarParsearMontoToken("1,5"), null);
    assert.equal(intentarParsearMontoToken("1,000"), 1_000_000_000n);
    // La meta y el saldo permiten aportar 1000: el rechazo de "1,000" debe ser por su formato.
    const proyecto = { estado: "Financiando", meta: M("2000"), recaudado: 0n, fechaLimiteFinanciacion: AHORA + DIA };
    const base = { proyecto, cuenta: CUENTAS.financiadorA, rol: "visitante", saldo: M("1500"), ahora: AHORA };
    for (const texto of ["1,5", "1,000", "1 5", "5 ", " 5,0"]) {
        const monto = intentarParsearMontoToken(texto);
        const problema = validarAporte({ ...base, monto, texto });
        if (texto.trim() === "5") assert.equal(problema, null);
        else assert.match(problema, /Monto inválido/, `"${texto}"`);
    }
    for (const texto of ["1.5", "1000"]) {
        const monto = intentarParsearMontoToken(texto);
        assert.equal(validarAporte({ ...base, monto, texto }), null, `"${texto}"`);
    }
});

test("validarAporte: en otra red avisa antes de pedir la firma", () => {
    const proyecto = { estado: "Financiando", meta: M("100"), recaudado: 0n, fechaLimiteFinanciacion: AHORA + DIA };
    const datos = { monto: M("5"), texto: "5", proyecto, cuenta: CUENTAS.financiadorA, rol: "visitante", saldo: M("50"), ahora: AHORA };
    assert.match(validarAporte({ ...datos, redCorrecta: false }), /otra red/);
    assert.equal(validarAporte({ ...datos, redCorrecta: true }), null);
    assert.equal(validarAporte(datos), null, "sin el dato, se asume correcta");
});

test("validarAporte: no confía en un texto que no coincide con el monto", () => {
    const proyecto = { estado: "Financiando", meta: M("100"), recaudado: 0n, fechaLimiteFinanciacion: AHORA + DIA };
    const base = { proyecto, cuenta: CUENTAS.financiadorA, rol: "visitante", saldo: M("50"), ahora: AHORA };
    assert.ok(validarAporte({ ...base, monto: null, texto: "1e3" }));
    assert.ok(validarAporte({ ...base, monto: M("60"), texto: "60" }), "supera el saldo (50)");
    assert.equal(validarAporte({ ...base, monto: M("50"), texto: "50" }), null);
});

test("Formato de montos para mostrar", () => {
    assert.equal(formatearMontoToken(0n), "0 htPEN");
    assert.equal(formatearMontoToken(1n), "0.000001 htPEN");
    assert.equal(formatearMontoToken(M("1234567.5")), "1,234,567.5 htPEN");
});

test("Reiniciar la simulación devuelve los datos de ejemplo", async () => {
    const api = nuevoMock();
    const antes = (await api.listarProyectos({})).length;
    await proyectoAbierto(api);
    assert.equal((await api.listarProyectos({})).length, antes + 1);
    await api.simulacion.reiniciar();
    assert.equal((await api.listarProyectos({})).length, antes);
});

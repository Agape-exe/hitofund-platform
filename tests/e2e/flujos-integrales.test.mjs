// Flujos integrales de HitoFund con el adaptador mock: de la publicación al pago o al reembolso,
// usando la misma lógica que las pantallas (validaciones, metadatos con su hash y revisión).
//     node --test tests/e2e/flujos-integrales.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { CUENTAS } from "../../frontend/shared/mocks/datos-ejemplo.js";

// Las pantallas importan la interfaz común, que usa localStorage y window al cargarse.
const memoria = new Map();
globalThis.localStorage ??= {
    getItem: (k) => memoria.get(k) ?? null,
    setItem: (k, v) => memoria.set(k, String(v)),
    removeItem: (k) => memoria.delete(k)
};
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };

// Los metadatos "publicados" se sirven como lo haría la URL Raw de un Gist.
const gists = new Map();
globalThis.fetch = async (url) => (gists.has(url) ? new Response(gists.get(url)) : new Response("", { status: 404 }));

const { construirMetadatosProyecto, generarMetadatosYHash, calcularHash } =
    await import("../../frontend/shared/evidence/hash.js");
const { validarProyectoYHitos, validarEnlaceMetadatos, validarEnlaceDrive } =
    await import("../../frontend/shared/evidence/validation.js");
const { parsearMontoToken: M } = await import("../../frontend/shared/evidence/money.js");
const { cargarMetadatos } = await import("../../frontend/executor/js/interfaz-ejecutor.js");
const { validarAporte } = await import("../../frontend/funder/js/validacion-aporte.js");
const { ejecutarAccion, cargarEncargos, clasificarEncargos } = await import("../../frontend/verifier/js/encargos.js");
const {
    aprobarRevision,
    cancelarPorVencimiento,
    comprobarIntegridad,
    criterioVerificado,
    instantanea,
    puedeCancelarPorVencimiento,
    rechazarRevision
} = await import("../../frontend/verifier/js/revision.js");

const AHORA = 1_800_000_000;
const DIA = 86_400;
const { ejecutor1: EJECUTOR, verificador1: VERIFICADOR, financiadorA: A, financiadorB: B, visitante: VISITANTE } = CUENTAS;

const conCodigo = (codigo) => (error) => error.codigo === codigo;

function nuevoMock() {
    return crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
}

async function como(api, cuenta) {
    await api.simulacion.cambiarCuenta(cuenta);
    await api.conectar();
}

const saldo = (api, cuenta) => api.obtenerSaldoToken(cuenta);
const estado = async (api, id) => (await api.obtenerProyecto(id)).estado;

/** El ejecutor valida el formulario, genera y publica los metadatos y crea el proyecto (2 hitos: 400 y 600). */
async function publicar(api) {
    await como(api, EJECUTOR);
    const hitos = [
        { entregable: "Prototipo", monto: "400", fechaLimite: AHORA + 30 * DIA, criterioAceptacion: "Funciona en banco." },
        { entregable: "Informe", monto: "600", fechaLimite: AHORA + 50 * DIA, criterioAceptacion: "Incluye resultados." }
    ];
    const formulario = {
        titulo: "Proyecto integral", categoria: "1", descripcion: "Proyecto ficticio de prueba.",
        ejecutorNombre: "Equipo Ejemplo", ejecutorOrganizacion: "Universidad Ejemplo", ejecutorDireccion: EJECUTOR,
        verificadorDireccion: VERIFICADOR, meta: "1000",
        fechaLimiteAceptacion: AHORA + 3 * DIA, fechaLimiteFinanciacion: AHORA + 10 * DIA,
        plazoRevisionSegundos: 3 * DIA
    };
    const validacion = validarProyectoYHitos(formulario, hitos, EJECUTOR, AHORA);
    assert.deepEqual(validacion.errores, []);

    const metadatos = await generarMetadatosYHash(construirMetadatosProyecto({ ...formulario, hitos }));
    const enlace = `https://gist.githubusercontent.com/demo/1/raw/2/${gists.size}.json`;
    assert.equal(validarEnlaceMetadatos(enlace).advertencia, null);
    gists.set(enlace, metadatos.jsonExacto);

    const { id } = await api.crearProyecto(
        {
            titulo: formulario.titulo, categoria: "Universitario", verificador: VERIFICADOR, meta: M("1000"),
            fechaLimiteAceptacion: formulario.fechaLimiteAceptacion,
            fechaLimiteFinanciacion: formulario.fechaLimiteFinanciacion,
            plazoRevision: formulario.plazoRevisionSegundos,
            metadatosURI: enlace, metadatosHash: metadatos.hash
        },
        hitos.map((h) => ({ entregable: h.entregable, monto: M(h.monto), fechaLimite: h.fechaLimite }))
    );
    return id;
}

/** El verificador lee los metadatos publicados y acepta el encargo. */
async function aceptar(api, id) {
    await como(api, VERIFICADOR);
    const grupos = clasificarEncargos(await cargarEncargos(api), await api.obtenerTiempo());
    assert.ok(grupos.aceptacion.some((e) => e.proyecto.id === id), "el encargo debe aparecer por aceptar");
    const metadatos = await cargarMetadatos(await api.obtenerProyecto(id));
    assert.equal(metadatos.origen, "enlace");
    assert.equal(criterioVerificado(metadatos, 0), "Funciona en banco.");
    await ejecutarAccion(api, "aceptar", id);
}

async function aportar(api, cuenta, id, texto) {
    await como(api, cuenta);
    const [proyecto, rol, disponible, ahora] = await Promise.all([
        api.obtenerProyecto(id), api.obtenerRol(id), api.obtenerSaldoToken(), api.obtenerTiempo()
    ]);
    const monto = M(texto);
    assert.equal(validarAporte({ monto, texto, proyecto, cuenta, rol, saldo: disponible, ahora }), null);
    await api.autorizarTokens(monto);
    await api.depositar(id, monto);
}

/** Publica, acepta y completa la financiación: A aporta 700 y B 300. */
async function enEjecucion(api) {
    const id = await publicar(api);
    await aceptar(api, id);
    await aportar(api, A, id, "700");
    await aportar(api, B, id, "300");
    assert.equal(await estado(api, id), "EnEjecucion");
    return id;
}

/** El ejecutor presenta un archivo para el hito actual. Devuelve sus bytes. */
async function entregar(api, id, contenido) {
    await como(api, EJECUTOR);
    const archivo = new TextEncoder().encode(contenido);
    const enlace = "https://drive.google.com/file/d/entrega/view";
    assert.equal(validarEnlaceDrive(enlace).valido, true);
    const { hitoActual } = await api.obtenerProyecto(id);
    await api.presentarEvidencia(id, hitoActual, enlace, await calcularHash(archivo));
    return archivo;
}

/** Lo que el verificador tiene en pantalla al revisar. */
async function abrirRevision(api, id) {
    await como(api, VERIFICADOR);
    const [proyecto, hitos] = await Promise.all([api.obtenerProyecto(id), api.obtenerHitos(id)]);
    const metadatos = await cargarMetadatos(proyecto);
    return { vista: instantanea(proyecto, hitos), criterio: criterioVerificado(metadatos, proyecto.hitoActual) };
}

async function aprobar(api, id, archivo) {
    const { vista, criterio } = await abrirRevision(api, id);
    const { hash, coincide } = await comprobarIntegridad(archivo, vista.evidenciaHash);
    assert.equal(coincide, true);
    await aprobarRevision(api, { id, vista, criterio, hashArchivo: hash, revisoCriterio: true });
}

async function reembolsar(api, id, cuenta, esperado) {
    await como(api, cuenta);
    const antes = await api.obtenerSaldoToken();
    assert.equal(await api.reembolsoDisponible(id), esperado);
    await api.retirarReembolso(id);
    assert.equal((await api.obtenerSaldoToken()) - antes, esperado);
    await assert.rejects(api.retirarReembolso(id), conCodigo("YA_REEMBOLSADO"));
}

async function eventos(api, id) {
    return (await api.obtenerHistorial({ idProyecto: id }))
        .filter((e) => e.contrato === "HitoFund")
        .map((e) => e.nombre);
}

test("Completado: publicar, aceptar, financiar y aprobar los dos hitos paga la meta", async () => {
    const api = nuevoMock();
    const cobradoAntes = await saldo(api, EJECUTOR);
    const id = await enEjecucion(api);

    await aprobar(api, id, await entregar(api, id, "prototipo v1"));
    assert.equal((await saldo(api, EJECUTOR)) - cobradoAntes, M("400"));
    await aprobar(api, id, await entregar(api, id, "informe v1"));

    const p = await api.obtenerProyecto(id);
    assert.equal(p.estado, "Completado");
    assert.equal(p.pagado, p.meta);
    assert.equal((await saldo(api, EJECUTOR)) - cobradoAntes, M("1000"));
    assert.deepEqual(await eventos(api, id), [
        "ProyectoCreado", "EncargoAceptado", "AporteRealizado", "AporteRealizado", "FinanciacionCompletada",
        "EvidenciaPresentada", "HitoAprobado", "EvidenciaPresentada", "HitoAprobado", "ProyectoCompletado"
    ]);
    await como(api, A);
    await assert.rejects(api.retirarReembolso(id), conCodigo("SIN_REEMBOLSOS"));
});

test("Rechazo y reenvío: un archivo distinto no se aprueba y el segundo intento sí", async () => {
    const api = nuevoMock();
    const id = await enEjecucion(api);
    await entregar(api, id, "prototipo incompleto");

    const primera = await abrirRevision(api, id);
    const ajeno = await comprobarIntegridad(new TextEncoder().encode("otro archivo"), primera.vista.evidenciaHash);
    assert.equal(ajeno.coincide, false);
    await assert.rejects(
        aprobarRevision(api, { id, ...primera, hashArchivo: ajeno.hash, revisoCriterio: true }),
        conCodigo("HASH_NO_COINCIDE")
    );
    await rechazarRevision(api, { id, vista: primera.vista, motivo: "Falta el diagrama." });
    let [hito] = await api.obtenerHitos(id);
    assert.deepEqual([hito.estado, hito.motivoRechazo, hito.intentos], ["Rechazado", "Falta el diagrama.", 1]);

    const corregido = await entregar(api, id, "prototipo con diagrama");
    await aprobar(api, id, corregido);
    [hito] = await api.obtenerHitos(id);
    assert.deepEqual([hito.estado, hito.intentos], ["Aprobado", 2]);
    assert.equal((await api.obtenerProyecto(id)).hitoActual, 1);
});

test("Financiación fallida: vence sin llegar a la meta y cada aportante recupera todo", async () => {
    const api = nuevoMock();
    const id = await publicar(api);
    await aceptar(api, id);
    await aportar(api, A, id, "250");
    await aportar(api, B, id, "100");

    await como(api, VISITANTE);
    await assert.rejects(api.resolverFinanciacionVencida(id), conCodigo("FINANCIACION_VIGENTE"));
    await api.simulacion.adelantarTiempo(11 * DIA);
    await api.resolverFinanciacionVencida(id);
    assert.equal(await estado(api, id), "Fallido");

    await reembolsar(api, id, A, M("250"));
    await reembolsar(api, id, B, M("100"));
});

test("Cancelación durante la financiación: solo el ejecutor, con devolución íntegra", async () => {
    const api = nuevoMock();
    const id = await publicar(api);
    await aceptar(api, id);
    await aportar(api, A, id, "200");

    await como(api, A);
    await assert.rejects(api.cancelar(id), conCodigo("SOLO_EJECUTOR_EN_FINANCIACION"));
    await como(api, EJECUTOR);
    await api.cancelar(id);
    assert.equal(await estado(api, id), "Cancelado");
    await reembolsar(api, id, A, M("200"));
});

test("Cancelación en ejecución: se reparte solo lo no pagado, en proporción a cada aporte", async () => {
    const api = nuevoMock();
    const id = await enEjecucion(api);
    await aprobar(api, id, await entregar(api, id, "prototipo"));

    await como(api, EJECUTOR);
    await api.cancelar(id);
    const p = await api.obtenerProyecto(id);
    assert.equal(p.saldoReembolsable, M("600"));
    await reembolsar(api, id, A, M("420"));
    await reembolsar(api, id, B, M("180"));
    assert.equal((await api.obtenerProyecto(id)).totalReembolsado, p.saldoReembolsable);
});

test("Vencimiento de la aceptación: cualquiera cierra el encargo y queda anulado", async () => {
    const api = nuevoMock();
    const id = await publicar(api);
    await api.simulacion.adelantarTiempo(3 * DIA + 1);

    await como(api, VERIFICADOR);
    await assert.rejects(ejecutarAccion(api, "aceptar", id), conCodigo("PLAZO_ACEPTACION_VENCIDO"));
    await como(api, VISITANTE);
    await ejecutarAccion(api, "resolver", id);
    assert.equal(await estado(api, id), "Anulado");
});

test("Encargo rechazado: el proyecto queda anulado y no admite aportes", async () => {
    const api = nuevoMock();
    const id = await publicar(api);
    await como(api, VERIFICADOR);
    await ejecutarAccion(api, "rechazar", id);
    assert.equal(await estado(api, id), "Anulado");

    await como(api, A);
    await api.autorizarTokens(M("10"));
    await assert.rejects(api.depositar(id, M("10")), conCodigo("ESTADO_NO_PERMITIDO"));
});

test("Vencimiento de la entrega: un aportante cancela y los dos recuperan su parte", async () => {
    const api = nuevoMock();
    const id = await enEjecucion(api);
    await como(api, A);
    await assert.rejects(api.cancelar(id), conCodigo("SIN_CAUSAL_CANCELACION"));

    await api.simulacion.adelantarTiempo(30 * DIA + 1);
    await como(api, EJECUTOR);
    await assert.rejects(
        api.presentarEvidencia(id, 0, "https://drive.google.com/file/d/tarde/view", `0x${"ab".repeat(32)}`),
        conCodigo("PLAZO_HITO_VENCIDO")
    );
    await como(api, A);
    await api.cancelar(id);
    assert.equal(await estado(api, id), "Cancelado");
    await reembolsar(api, id, A, M("700"));
    await reembolsar(api, id, B, M("300"));
});

test("Vencimiento de la revisión: no hay aprobación automática; el verificador puede cancelar", async () => {
    const api = nuevoMock();
    const id = await enEjecucion(api);
    const archivo = await entregar(api, id, "prototipo");
    const abierta = await abrirRevision(api, id);
    assert.equal(await puedeCancelarPorVencimiento(api, await api.obtenerProyecto(id), VERIFICADOR), false);

    await api.simulacion.adelantarTiempo(3 * DIA + 1);
    const { hash } = await comprobarIntegridad(archivo, abierta.vista.evidenciaHash);
    await assert.rejects(
        aprobarRevision(api, { id, ...abierta, hashArchivo: hash, revisoCriterio: true }),
        conCodigo("PLAZO_REVISION_VENCIDO")
    );
    assert.equal((await api.obtenerProyecto(id)).pagado, 0n);
    await cancelarPorVencimiento(api, id);
    assert.equal(await estado(api, id), "Cancelado");
    await reembolsar(api, id, A, M("700"));
    await reembolsar(api, id, B, M("300"));
});

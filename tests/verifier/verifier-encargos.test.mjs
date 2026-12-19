// Pruebas del Módulo 05 (verificador), parte 1: "Mis encargos" y aceptar o rechazar.
// Se ejecutan en Node sin navegador, con el adaptador mock en memoria y el reloj fijo:
//     node --test tests/verifier/verifier-encargos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { CUENTAS, PROYECTOS } from "../../frontend/shared/mocks/datos-ejemplo.js";

// La lógica importa la interfaz común, que usa localStorage y window al cargarse. En Node los simulamos.
const memoria = new Map();
globalThis.localStorage ??= {
    getItem: (k) => memoria.get(k) ?? null,
    setItem: (k, v) => memoria.set(k, String(v)),
    removeItem: (k) => memoria.delete(k)
};
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
const {
    accionesEncargo,
    cargarEncargos,
    clasificarEncargos,
    conflictoIntereses,
    ejecutarAccion
} = await import("../../frontend/verifier/js/encargos.js");

const AHORA = 1_800_000_000;
const ID = PROYECTOS.biblioteca; // espera la aceptación de Verificador 1

async function crearMock(cuenta = CUENTAS.verificador1) {
    const api = crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
    await usarCuenta(api, cuenta);
    return api;
}

async function usarCuenta(api, direccion) {
    await api.simulacion.cambiarCuenta(direccion);
    await api.conectar();
}

async function listar(api) {
    const grupos = clasificarEncargos(await cargarEncargos(api), await api.obtenerTiempo());
    return Object.fromEntries(Object.entries(grupos).map(([g, lista]) => [g, lista.map((e) => e.proyecto.id).sort()]));
}

async function acciones(api) {
    return accionesEncargo({
        proyecto: await api.obtenerProyecto(ID),
        cuenta: await api.obtenerCuenta(),
        ahora: await api.obtenerTiempo()
    });
}

const conCodigo = (codigo) => (error) => error.codigo === codigo;

async function vencerAceptacion(api) {
    const { fechaLimiteAceptacion } = await api.obtenerProyecto(ID);
    await api.simulacion.adelantarTiempo(fechaLimiteAceptacion - await api.obtenerTiempo() + 1);
}

test("Listado: separa por aceptar, por revisar y el resto del Verificador 1", async () => {
    const api = await crearMock();
    assert.deepEqual(await listar(api), {
        aceptacion: [ID],
        revision: [PROYECTOS.robotVelocista],
        resto: [PROYECTOS.sensoresIot]
    });
});

test("Listado: cada verificador ve solo sus encargos; sin encargos queda vacío", async () => {
    const api = await crearMock(CUENTAS.verificador2);
    const propios = await cargarEncargos(api);
    assert.ok(propios.length > 0);
    assert.ok(propios.every((e) => e.proyecto.verificador === CUENTAS.verificador2));

    await usarCuenta(api, CUENTAS.visitante);
    assert.deepEqual(await cargarEncargos(api), []);
});

test("Listado: con la revisión vencida el hito deja de estar 'por revisar'", async () => {
    const api = await crearMock();
    const p = await api.obtenerProyecto(PROYECTOS.robotVelocista);
    await api.simulacion.adelantarTiempo(p.plazoRevision);
    const grupos = await listar(api);
    assert.deepEqual(grupos.revision, []);
    assert.ok(grupos.resto.includes(PROYECTOS.robotVelocista));
});

test("Cuenta distinta a la designada: sin botones y sin firma", async () => {
    const api = await crearMock(CUENTAS.verificador2);
    const permitidas = await acciones(api);
    assert.equal(permitidas.aceptar, false);
    assert.equal(permitidas.rechazar, false);
    await assert.rejects(ejecutarAccion(api, "aceptar", ID), conCodigo("SOLO_VERIFICADOR"));
    await assert.rejects(ejecutarAccion(api, "rechazar", ID), conCodigo("SOLO_VERIFICADOR"));
    assert.equal((await api.obtenerProyecto(ID)).estado, "EsperandoVerificador");
});

test("Aceptar: el proyecto pasa a Financiando y devuelve comprobante", async () => {
    const api = await crearMock();
    let enviado = null;
    const tx = await ejecutarAccion(api, "aceptar", ID, { alEnviar: (hash) => { enviado = hash; } });
    assert.equal(enviado, tx.hash);
    assert.equal(tx.simulado, true);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Financiando");
    assert.deepEqual((await listar(api)).aceptacion, []);
    assert.equal((await acciones(api)).aceptar, false);
    await assert.rejects(ejecutarAccion(api, "rechazar", ID), conCodigo("ESTADO_NO_PERMITIDO"));
});

test("Rechazar: el proyecto queda Anulado", async () => {
    const api = await crearMock();
    await ejecutarAccion(api, "rechazar", ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Anulado");
    assert.deepEqual((await listar(api)).aceptacion, []);
});

test("Último segundo del plazo: todavía se puede aceptar", async () => {
    const api = await crearMock();
    const { fechaLimiteAceptacion } = await api.obtenerProyecto(ID);
    await api.simulacion.adelantarTiempo(fechaLimiteAceptacion - await api.obtenerTiempo());
    assert.equal((await acciones(api)).aceptar, true);
    await ejecutarAccion(api, "aceptar", ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Financiando");
});

test("Plazo vencido: no se acepta ni rechaza y se puede cerrar el encargo", async () => {
    const api = await crearMock();
    await assert.rejects(ejecutarAccion(api, "resolver", ID), conCodigo("PLAZO_ACEPTACION_VIGENTE"));
    await vencerAceptacion(api);

    const permitidas = await acciones(api);
    assert.deepEqual(
        [permitidas.aceptar, permitidas.rechazar, permitidas.resolver],
        [false, false, true]
    );
    await assert.rejects(ejecutarAccion(api, "aceptar", ID), conCodigo("PLAZO_ACEPTACION_VENCIDO"));
    await assert.rejects(ejecutarAccion(api, "rechazar", ID), conCodigo("PLAZO_ACEPTACION_VENCIDO"));

    await ejecutarAccion(api, "resolver", ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Anulado");
});

test("Firma rechazada: no cambia el proyecto y se puede reintentar", async () => {
    const api = await crearMock();
    api.simulacion.rechazarSiguienteFirma();
    await assert.rejects(ejecutarAccion(api, "aceptar", ID), conCodigo("FIRMA_RECHAZADA"));
    assert.equal((await api.obtenerProyecto(ID)).estado, "EsperandoVerificador");
    await ejecutarAccion(api, "aceptar", ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Financiando");
});

test("Billetera desconectada: no se envía nada", async () => {
    const api = await crearMock();
    await api.desconectar();
    await assert.rejects(ejecutarAccion(api, "aceptar", ID), conCodigo("BILLETERA_NO_CONECTADA"));
});

test("Conflicto de intereses: cuenta que además es ejecutor o aportante", () => {
    const proyecto = { ejecutor: CUENTAS.ejecutor1 };
    const aportes = [{ direccion: CUENTAS.financiadorA, monto: 1n }];
    const motivos = (cuenta) => conflictoIntereses({ proyecto, cuenta, aportes });
    assert.deepEqual(motivos(CUENTAS.verificador1), []);
    assert.deepEqual(motivos(CUENTAS.ejecutor1), ["ejecutor"]);
    assert.deepEqual(motivos(CUENTAS.financiadorA), ["aportante"]);
    assert.deepEqual(motivos(null), []);
});

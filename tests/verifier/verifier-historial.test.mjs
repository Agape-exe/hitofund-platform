// Pruebas del Módulo 05 (verificador), parte 3: historial de decisiones.
// Se ejecutan en Node sin navegador, con el adaptador mock en memoria y el reloj fijo:
//     node --test tests/verifier/verifier-historial.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { CUENTAS, PROYECTOS } from "../../frontend/shared/mocks/datos-ejemplo.js";
import {
    cargarHistorial,
    filasDecisiones,
    filtrarFilas,
    proyectosConDecisiones
} from "../../frontend/verifier/js/historial.js";

const AHORA = 1_800_000_000;

async function usarCuenta(api, direccion) {
    await api.simulacion.cambiarCuenta(direccion);
    await api.conectar();
}

async function crearMock(cuenta = CUENTAS.verificador1) {
    const api = crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
    await usarCuenta(api, cuenta);
    return api;
}

const resumen = (filas) => filas.map((f) => [f.tipo, f.idProyecto]);

test("Solo aparecen proyectos en los que la cuenta es verificador", async () => {
    const api = await crearMock();
    for (const cuenta of [CUENTAS.verificador1, CUENTAS.verificador2]) {
        await usarCuenta(api, cuenta);
        const filas = await cargarHistorial(api);
        assert.ok(filas.length > 0);
        assert.ok(filas.every((f) => f.proyecto.verificador === cuenta));
    }
    await usarCuenta(api, CUENTAS.verificador1);
    assert.deepEqual(resumen(await cargarHistorial(api)), [
        ["encargoAceptado", PROYECTOS.sensoresIot],
        ["encargoAceptado", PROYECTOS.robotVelocista]
    ]);
});

test("Los cuatro tipos de decisión, con monto, motivo y comprobante", async () => {
    const api = await crearMock();
    const aceptar = await api.aceptarVerificador(PROYECTOS.biblioteca);
    const aprobar = await api.aprobarHito(PROYECTOS.robotVelocista);

    await usarCuenta(api, CUENTAS.ejecutor1);
    await api.presentarEvidencia(
        PROYECTOS.robotVelocista, 1, "https://example.com/e",
        (await api.obtenerHitos(PROYECTOS.robotVelocista))[0].evidenciaHash
    );
    await usarCuenta(api, CUENTAS.verificador1);
    const rechazar = await api.rechazarHito(PROYECTOS.robotVelocista, "Falta la calibración.");

    const [rechazado, aprobado, aceptado] = await cargarHistorial(api);
    assert.deepEqual(
        [rechazado.tipo, rechazado.indiceHito, rechazado.motivo, rechazado.monto, rechazado.hash],
        ["hitoRechazado", 1, "Falta la calibración.", null, rechazar.hash]
    );
    assert.equal(rechazado.entregable, "Sensores y control PID calibrados");
    assert.deepEqual(
        [aprobado.tipo, aprobado.indiceHito, aprobado.monto, aprobado.motivo, aprobado.hash],
        ["hitoAprobado", 0, 800_000000n, "", aprobar.hash]
    );
    assert.deepEqual(
        [aceptado.tipo, aceptado.indiceHito, aceptado.fecha, aceptado.hash],
        ["encargoAceptado", null, aceptar.timestamp, aceptar.hash]
    );
});

test("Rechazar un encargo aparece una sola vez, como encargo rechazado", async () => {
    const api = await crearMock();
    await api.rechazarEncargo(PROYECTOS.biblioteca);
    const filas = (await cargarHistorial(api)).filter((f) => f.idProyecto === PROYECTOS.biblioteca);
    assert.deepEqual(resumen(filas), [["encargoRechazado", PROYECTOS.biblioteca]]);
    assert.equal(filas[0].proyecto.estado, "Anulado");
});

test("Orden: de la más reciente a la más antigua", async () => {
    const api = await crearMock(CUENTAS.verificador2);
    const filas = await cargarHistorial(api);
    const fechas = filas.map((f) => f.fecha);
    assert.deepEqual(fechas, [...fechas].sort((a, b) => b - a));
    assert.deepEqual(
        [filas[0].tipo, filas[0].idProyecto],
        ["hitoRechazado", PROYECTOS.huerto]
    );
});

test("Orden: con la misma fecha manda el orden de la cadena", () => {
    const evento = (hashTx) => ({
        contrato: "HitoFund", nombre: "EncargoAceptado", idProyecto: 1, datos: {}, timestamp: AHORA, hashTx
    });
    const filas = filasDecisiones([evento("a"), evento("b")], [{ id: 1 }]);
    assert.deepEqual(filas.map((f) => f.hash), ["b", "a"]);
});

test("Filtros por proyecto y por decisión, juntos y por separado", async () => {
    const api = await crearMock(CUENTAS.verificador2);
    const filas = await cargarHistorial(api);

    const deTutorias = filtrarFilas(filas, { idProyecto: PROYECTOS.tutorias });
    assert.deepEqual(deTutorias.map((f) => f.tipo), ["hitoAprobado", "hitoRechazado", "hitoAprobado", "encargoAceptado"]);

    const rechazos = filtrarFilas(filas, { tipo: "hitoRechazado" });
    assert.deepEqual(rechazos.map((f) => f.idProyecto), [PROYECTOS.huerto, PROYECTOS.tutorias]);

    assert.equal(filtrarFilas(filas, { idProyecto: PROYECTOS.tutorias, tipo: "hitoRechazado" }).length, 1);
    assert.deepEqual(filtrarFilas(filas, { idProyecto: PROYECTOS.documental, tipo: "hitoRechazado" }), []);
    assert.equal(filtrarFilas(filas).length, filas.length);
    assert.deepEqual(
        proyectosConDecisiones(filas).map((p) => p.id),
        [PROYECTOS.documental, PROYECTOS.tutorias, PROYECTOS.huerto]
    );
});

test("La anulación por plazo vencido no es una decisión del verificador", async () => {
    const api = await crearMock();
    const antes = resumen(await cargarHistorial(api));
    const { fechaLimiteAceptacion } = await api.obtenerProyecto(PROYECTOS.biblioteca);
    await api.simulacion.adelantarTiempo(fechaLimiteAceptacion - await api.obtenerTiempo() + 1);
    // La cierra el propio verificador y aun así no decidió sobre el encargo.
    await api.resolverAceptacionVencida(PROYECTOS.biblioteca);
    assert.equal((await api.obtenerProyecto(PROYECTOS.biblioteca)).estado, "Anulado");
    assert.deepEqual(resumen(await cargarHistorial(api)), antes);
});

test("Historial vacío para una cuenta que no es verificador", async () => {
    const api = await crearMock(CUENTAS.visitante);
    assert.deepEqual(await cargarHistorial(api), []);
    await usarCuenta(api, CUENTAS.ejecutor1);
    assert.deepEqual(await cargarHistorial(api), []);
});

// Pruebas del Módulo 05 (verificador), parte 2: revisión de evidencias y decisión sobre el hito.
// Se ejecutan en Node sin navegador, con el adaptador mock en memoria y el reloj fijo:
//     node --test tests/verifier/verifier-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { ARCHIVOS, CUENTAS, PROYECTOS } from "../../frontend/shared/mocks/datos-ejemplo.js";

// La lógica importa la interfaz común, que usa localStorage y window al cargarse. En Node los simulamos.
const memoria = new Map();
globalThis.localStorage ??= {
    getItem: (k) => memoria.get(k) ?? null,
    setItem: (k, v) => memoria.set(k, String(v)),
    removeItem: (k) => memoria.delete(k)
};
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
const {
    aprobarRevision,
    cancelarPorVencimiento,
    comprobarIntegridad,
    criterioVerificado,
    estadoRevision,
    faltaParaAprobar,
    instantanea,
    motivoValido,
    puedeCancelarPorVencimiento,
    rechazarRevision
} = await import("../../frontend/verifier/js/revision.js");

const AHORA = 1_800_000_000;
const ID = PROYECTOS.robotVelocista; // hito 1 en revisión de Verificador 1
const CRITERIO = "Informe con fotos y una prueba en pista recta de al menos 2 m/s.";
const MONTO = 800_000000n;

const bytesDe = (archivo) => readFile(new URL(`../../frontend/shared/mocks/archivos/${archivo.ruta}`, import.meta.url));
const ORIGINAL = await bytesDe(ARCHIVOS.evidencias.robotHito1);
const ALTERADO = await bytesDe(ARCHIVOS.evidencias.robotHito1Alterado);

async function usarCuenta(api, direccion) {
    await api.simulacion.cambiarCuenta(direccion);
    await api.conectar();
}

async function crearMock(cuenta = CUENTAS.verificador1) {
    const api = crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
    await usarCuenta(api, cuenta);
    return api;
}

async function leer(api) {
    const [proyecto, hitos, cuenta, ahora] = await Promise.all([
        api.obtenerProyecto(ID),
        api.obtenerHitos(ID),
        api.obtenerCuenta(),
        api.obtenerTiempo()
    ]);
    return { proyecto, hitos, cuenta, ahora };
}

/** Lo que tendría la pantalla al confirmar una aprobación correcta. */
async function decision(api, cambios = {}) {
    const { proyecto, hitos } = await leer(api);
    const vista = instantanea(proyecto, hitos);
    const { hash } = await comprobarIntegridad(ORIGINAL, vista.evidenciaHash);
    return { id: ID, vista, hashArchivo: hash, revisoCriterio: true, criterio: CRITERIO, ...cambios };
}

async function reenviar(api, hash = ARCHIVOS.evidencias.robotHito1.hash) {
    await usarCuenta(api, CUENTAS.ejecutor1);
    await api.presentarEvidencia(ID, 0, "https://example.com/entrega-nueva", hash);
    await usarCuenta(api, CUENTAS.verificador1);
}

async function sinCambios(api) {
    const { proyecto, hitos } = await leer(api);
    assert.equal(hitos[0].estado, "EnRevision");
    assert.equal(proyecto.pagado, 0n);
    assert.equal(proyecto.hitoActual, 0);
}

const conCodigo = (codigo) => (error) => error.codigo === codigo;

test("Integridad: el archivo idéntico coincide y el alterado no", async () => {
    const { hito } = estadoRevision(await leer(await crearMock()));
    assert.equal((await comprobarIntegridad(ORIGINAL, hito.evidenciaHash)).coincide, true);
    const alterado = await comprobarIntegridad(ALTERADO, hito.evidenciaHash);
    assert.equal(alterado.coincide, false);
    assert.equal(alterado.hash, ARCHIVOS.evidencias.robotHito1Alterado.hash);
});

test("No se aprueba sin archivo coincidente, criterio revisado y, si no hay criterio, confirmación", async () => {
    const api = await crearMock();
    const alterado = await comprobarIntegridad(ALTERADO, ARCHIVOS.evidencias.robotHito1.hash);
    for (const [cambios, codigo] of [
        [{ hashArchivo: null }, "HASH_NO_COINCIDE"],
        [{ hashArchivo: alterado.hash }, "HASH_NO_COINCIDE"],
        [{ revisoCriterio: false }, "CRITERIO_SIN_REVISAR"],
        [{ criterio: null }, "CRITERIO_SIN_CONFIRMAR"]
    ]) {
        await assert.rejects(aprobarRevision(api, await decision(api, cambios)), conCodigo(codigo));
    }
    await sinCambios(api);
    await aprobarRevision(api, await decision(api, { criterio: null, aceptaSinCriterio: true }));
    assert.equal((await api.obtenerHitos(ID))[0].estado, "Aprobado");
});

test("Criterio verificado: solo si los metadatos definen uno para ese hito", () => {
    assert.equal(criterioVerificado(null, 0), null);
    assert.equal(criterioVerificado({ criterios: [""] }, 0), null);
    assert.equal(criterioVerificado({ criterios: ["A"] }, 1), null);
    assert.equal(criterioVerificado({ criterios: ["A"] }, 0), "A");
});

test("Cuenta no designada: no puede revisar, aprobar ni rechazar", async () => {
    const api = await crearMock();
    const propia = await decision(api);
    await usarCuenta(api, CUENTAS.verificador2);
    assert.equal(estadoRevision(await leer(api)).caso, "no-designado");
    await assert.rejects(aprobarRevision(api, propia), conCodigo("SOLO_VERIFICADOR"));
    await assert.rejects(rechazarRevision(api, { ...propia, motivo: "No" }), conCodigo("SOLO_VERIFICADOR"));
    await sinCambios(api);
});

test("Rechazo: el motivo vacío o de solo espacios no se envía", async () => {
    const api = await crearMock();
    const propia = await decision(api);
    for (const motivo of ["", "   ", " \n\t ", undefined]) {
        assert.equal(motivoValido(motivo), false);
        await assert.rejects(rechazarRevision(api, { ...propia, motivo }), conCodigo("MOTIVO_OBLIGATORIO"));
    }
    await sinCambios(api);
});

test("Aprobación: paga el monto del hito al ejecutor y avanza al siguiente", async () => {
    const api = await crearMock();
    const antes = await api.obtenerSaldoToken(CUENTAS.ejecutor1);
    let enviado = null;
    const tx = await aprobarRevision(api, await decision(api), { alEnviar: (hash) => { enviado = hash; } });
    assert.equal(enviado, tx.hash);
    assert.equal(tx.eventos.find((e) => e.nombre === "HitoAprobado").datos.monto, MONTO);
    assert.equal(await api.obtenerSaldoToken(CUENTAS.ejecutor1) - antes, MONTO);
    const despues = await leer(api);
    assert.equal(despues.proyecto.pagado, MONTO);
    assert.equal(despues.proyecto.hitoActual, 1);
    assert.equal(despues.hitos[0].estado, "Aprobado");
    assert.equal(estadoRevision(despues).caso, "sin-revision");
});

test("Rechazo y reenvío: queda la observación y el segundo intento se puede aprobar", async () => {
    const api = await crearMock();
    const { vista } = await decision(api);
    await rechazarRevision(api, { id: ID, vista, motivo: "  Falta la prueba en pista.  " });
    const rechazado = await leer(api);
    assert.equal(rechazado.hitos[0].estado, "Rechazado");
    assert.equal(rechazado.hitos[0].motivoRechazo, "Falta la prueba en pista.");
    assert.equal(rechazado.proyecto.pagado, 0n);
    assert.equal(estadoRevision(rechazado).caso, "sin-revision");

    await reenviar(api);
    const { hito, caso } = estadoRevision(await leer(api));
    assert.deepEqual([caso, hito.intentos], ["abierta", 2]);
    await aprobarRevision(api, await decision(api));
    assert.equal((await api.obtenerProyecto(ID)).pagado, MONTO);
});

test("Revisión vencida: en el último segundo se decide; después ya no", async () => {
    const api = await crearMock();
    const propia = await decision(api);
    const { limite } = estadoRevision(await leer(api));
    await api.simulacion.adelantarTiempo(limite - await api.obtenerTiempo());
    assert.equal(estadoRevision(await leer(api)).caso, "abierta");

    await api.simulacion.adelantarTiempo(1);
    assert.equal(estadoRevision(await leer(api)).caso, "vencida");
    await assert.rejects(aprobarRevision(api, propia), conCodigo("PLAZO_REVISION_VENCIDO"));
    await assert.rejects(rechazarRevision(api, { ...propia, motivo: "Tarde" }), conCodigo("PLAZO_REVISION_VENCIDO"));
    await sinCambios(api);
});

test("Datos cambiados antes de firmar: otro intento o hash no se firma", async () => {
    const api = await crearMock();
    const vieja = await decision(api);
    await rechazarRevision(api, { ...vieja, motivo: "Corrige la cifra." });
    // Cambió el estado del hito.
    await assert.rejects(aprobarRevision(api, vieja), conCodigo("DATOS_CAMBIARON"));

    // Vuelve a estar en revisión, con el mismo archivo: cambió el intento.
    await reenviar(api);
    await assert.rejects(aprobarRevision(api, vieja), conCodigo("DATOS_CAMBIARON"));
    await assert.rejects(rechazarRevision(api, { ...vieja, motivo: "No" }), conCodigo("DATOS_CAMBIARON"));
    await sinCambios(api);

    // Mismo intento que el mostrado, pero otro hash.
    const actual = await decision(api);
    const otra = { ...actual, vista: { ...actual.vista, evidenciaHash: ARCHIVOS.evidencias.robotHito1Alterado.hash } };
    await assert.rejects(rechazarRevision(api, { ...otra, motivo: "No" }), conCodigo("DATOS_CAMBIARON"));
    await sinCambios(api);
});

test("Firma rechazada: no cambia el hito y se puede reintentar", async () => {
    const api = await crearMock();
    const propia = await decision(api);
    api.simulacion.rechazarSiguienteFirma();
    await assert.rejects(aprobarRevision(api, propia), conCodigo("FIRMA_RECHAZADA"));
    api.simulacion.rechazarSiguienteFirma();
    await assert.rejects(rechazarRevision(api, { ...propia, motivo: "No" }), conCodigo("FIRMA_RECHAZADA"));
    await sinCambios(api);
    await aprobarRevision(api, propia);
    assert.equal((await api.obtenerProyecto(ID)).pagado, MONTO);
});

test("Billetera desconectada: no se envía nada", async () => {
    const api = await crearMock();
    const propia = await decision(api);
    await api.desconectar();
    await assert.rejects(aprobarRevision(api, propia), conCodigo("BILLETERA_NO_CONECTADA"));
});

test("El requisito pendiente lleva un mensaje para la pantalla", () => {
    const falta = faltaParaAprobar({ hashArchivo: null, hashRegistrado: ARCHIVOS.evidencias.robotHito1.hash });
    assert.equal(falta.codigo, "HASH_NO_COINCIDE");
    assert.ok(falta.mensaje.length > 0);
});

// ---------------------------------------------------------------------------
// Cancelación por vencimiento
// ---------------------------------------------------------------------------

async function puedeCancelar(api) {
    const { proyecto, cuenta } = await leer(api);
    return puedeCancelarPorVencimiento(api, proyecto, cuenta);
}

/** Pasa el último segundo del plazo de revisión de la entrega sembrada. */
async function vencerRevision(api) {
    const { proyecto, hitos, ahora } = await leer(api);
    const limite = hitos[proyecto.hitoActual].fechaEnvio + proyecto.plazoRevision;
    await api.simulacion.adelantarTiempo(limite - ahora + 1);
}

test("Cancelar: con la revisión vigente no se ofrece ni se firma", async () => {
    const api = await crearMock();
    assert.equal(await puedeCancelar(api), false);
    await assert.rejects(cancelarPorVencimiento(api, ID), conCodigo("SIN_CAUSAL_CANCELACION"));
    await sinCambios(api);
});

test("Cancelar: con la revisión vencida el verificador cancela y queda el saldo por reembolsar", async () => {
    const api = await crearMock();
    await vencerRevision(api);
    assert.equal(await puedeCancelar(api), true);

    let enviada = "";
    const tx = await cancelarPorVencimiento(api, ID, { alEnviar: (hash) => { enviada = hash; } });
    assert.equal(tx.hash, enviada);

    const p = await api.obtenerProyecto(ID);
    assert.equal(p.estado, "Cancelado");
    assert.equal(p.saldoReembolsable, p.recaudado - p.pagado);
    assert.equal(await puedeCancelar(api), false);
    await assert.rejects(cancelarPorVencimiento(api, ID), conCodigo("NO_CANCELABLE"));
});

test("Cancelar: también cuando vence el plazo del hito sin entrega vigente", async () => {
    const api = await crearMock();
    const { proyecto, hitos } = await leer(api);
    await rechazarRevision(api, { id: ID, vista: instantanea(proyecto, hitos), motivo: "Falta el informe." });
    assert.equal(await puedeCancelar(api), false);

    await api.simulacion.adelantarTiempo(hitos[0].fechaLimite - await api.obtenerTiempo() + 1);
    assert.equal(await puedeCancelar(api), true);
    await cancelarPorVencimiento(api, ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Cancelado");
});

test("Cancelar: solo lo ofrece y lo firma el verificador designado", async () => {
    const api = await crearMock();
    await vencerRevision(api);
    for (const cuenta of [CUENTAS.ejecutor1, CUENTAS.financiadorA, CUENTAS.visitante]) {
        await usarCuenta(api, cuenta);
        assert.equal(await puedeCancelar(api), false, cuenta);
        await assert.rejects(cancelarPorVencimiento(api, ID), conCodigo("SOLO_VERIFICADOR"));
    }
    await api.desconectar();
    await assert.rejects(cancelarPorVencimiento(api, ID), conCodigo("BILLETERA_NO_CONECTADA"));
    assert.equal((await api.obtenerProyecto(ID)).estado, "EnEjecucion");
});

test("Cancelar: si se rechaza la firma no cambia nada y se puede reintentar", async () => {
    const api = await crearMock();
    await vencerRevision(api);
    api.simulacion.rechazarSiguienteFirma();
    await assert.rejects(cancelarPorVencimiento(api, ID), conCodigo("FIRMA_RECHAZADA"));
    assert.equal((await api.obtenerProyecto(ID)).estado, "EnEjecucion");
    await cancelarPorVencimiento(api, ID);
    assert.equal((await api.obtenerProyecto(ID)).estado, "Cancelado");
});

import test from "node:test";
import assert from "node:assert/strict";
import { validarProyectoYHitos, puedePresentarEvidencia } from "../../frontend/shared/evidence/validation.js";
import { parsearMontoToken } from "../../frontend/shared/evidence/money.js";
import { MockHitoFundAdapter } from "../../frontend/shared/mocks/mock-adapter.js";
import { RealHitoFundAdapter, HITOFUND_ABI_MINIMO } from "../../frontend/shared/blockchain/real-adapter.js";
import { CUENTAS_PRUEBA_MOCK, ESTADOS_PROYECTO, ESTADOS_HITO } from "../../frontend/shared/api/constants.js";

const EJECUTOR = CUENTAS_PRUEBA_MOCK[0].direccion;
const OTRO_EJECUTOR = CUENTAS_PRUEBA_MOCK[1].direccion;
const VERIFICADOR = CUENTAS_PRUEBA_MOCK[2].direccion;
const AHORA = 1_800_000_000;

function datosBaseValidos() {
    return {
        titulo: "Robot velocista",
        categoria: "1",
        descripcion: "Robot seguidor de línea",
        meta: "2400",
        verificadorDireccion: VERIFICADOR,
        fechaLimiteAceptacion: AHORA + 86400,
        fechaLimiteFinanciacion: AHORA + 5 * 86400,
        plazoRevisionSegundos: 5 * 86400,
        ejecutorNombre: "Equipo Demo",
        ejecutorOrganizacion: "Universidad Demo",
        ejecutorDireccion: EJECUTOR
    };
}

function hitosBaseValidos() {
    return [
        { entregable: "Planos CAD", monto: "800", fechaLimite: AHORA + 10 * 86400, criterioAceptacion: "CAD 3D" },
        { entregable: "Prototipo", monto: "1000", fechaLimite: AHORA + 20 * 86400, criterioAceptacion: "Pista" },
        { entregable: "Entrega final", monto: "600", fechaLimite: AHORA + 30 * 86400, criterioAceptacion: "Informe" }
    ];
}

test("Datos incompletos: no publica", () => {
    const datos = datosBaseValidos();
    datos.titulo = "   ";
    datos.ejecutorOrganizacion = "";
    const res = validarProyectoYHitos(datos, hitosBaseValidos(), EJECUTOR, AHORA);
    assert.equal(res.valido, false);
    assert.ok(res.errores.length >= 2);
});

test("Dirección inválida o verificador igual al ejecutor: no publica", () => {
    const datos = datosBaseValidos();
    datos.verificadorDireccion = "0x1234";
    const res1 = validarProyectoYHitos(datos, hitosBaseValidos(), EJECUTOR, AHORA);
    assert.equal(res1.valido, false);

    datos.verificadorDireccion = EJECUTOR;
    const res2 = validarProyectoYHitos(datos, hitosBaseValidos(), EJECUTOR, AHORA);
    assert.equal(res2.valido, false);
});

test("Cero hitos: rechaza", () => {
    const res = validarProyectoYHitos(datosBaseValidos(), [], EJECUTOR, AHORA);
    assert.equal(res.valido, false);
    assert.ok(res.errores.some((e) => e.includes("al menos 1 hito")));
});

test("Once hitos: rechaza", () => {
    const once = Array.from({ length: 11 }, (_, i) => ({
        entregable: `Hito ${i + 1}`,
        monto: i === 0 ? "400" : "200",
        fechaLimite: AHORA + (10 + i) * 86400,
        criterioAceptacion: "Criterio"
    }));
    const res = validarProyectoYHitos(datosBaseValidos(), once, EJECUTOR, AHORA);
    assert.equal(res.valido, false);
    assert.ok(res.errores.some((e) => e.includes("10 hitos")));
});

test("Suma de hitos incorrecta: rechaza", () => {
    const hitos = hitosBaseValidos();
    hitos[2].monto = "500"; // Suma 2300 != 2400
    const res = validarProyectoYHitos(datosBaseValidos(), hitos, EJECUTOR, AHORA);
    assert.equal(res.valido, false);
    assert.ok(res.errores.some((e) => e.includes("Falta asignar")));
});

test("Fechas de hitos desordenadas: rechaza", () => {
    const hitos = hitosBaseValidos();
    hitos[1].fechaLimite = hitos[0].fechaLimite - 100;
    const res = validarProyectoYHitos(datosBaseValidos(), hitos, EJECUTOR, AHORA);
    assert.equal(res.valido, false);
    assert.ok(res.errores.some((e) => e.includes("orden cronológico")));
});

test("Publicación en MockHitoFundAdapter crea proyecto en EsperandoVerificador", async () => {
    const adapter = new MockHitoFundAdapter({ usarStorage: false });
    adapter.configurarSimulacion({ latenciaMs: 0 });
    await adapter.conectarBilletera(EJECUTOR);

    const ahoraReal = Math.floor(Date.now() / 1000);
    const res = await adapter.crearProyecto({
        titulo: "Proyecto Test",
        descripcion: "Descripción test",
        categoria: 1,
        verificador: VERIFICADOR,
        ejecutorNombre: "Ejecutor Test",
        ejecutorOrganizacion: "Org Test",
        meta: parsearMontoToken("2400").toString(),
        fechaLimiteAceptacion: ahoraReal + 86400,
        fechaLimiteFinanciacion: ahoraReal + 5 * 86400,
        plazoRevision: 5 * 86400,
        metadatosURI: "https://drive.google.com/file/d/test/view",
        metadatosHash: "0x" + "ab".repeat(32),
        hitos: [
            { entregable: "H1", criterioAceptacion: "C1", monto: "800000000", fechaLimite: ahoraReal + 10 * 86400 },
            { entregable: "H2", criterioAceptacion: "C2", monto: "1600000000", fechaLimite: ahoraReal + 20 * 86400 }
        ]
    });

    assert.equal(res.proyecto.estado, ESTADOS_PROYECTO.EsperandoVerificador);
    assert.match(res.txHash, /^0x[0-9a-f]{64}$/);
});

test("Transacción rechazada en adaptador Mock: lanza error y no muestra éxito", async () => {
    const adapter = new MockHitoFundAdapter({ usarStorage: false });
    adapter.configurarSimulacion({ latenciaMs: 0, simularRechazoTx: true });
    await adapter.conectarBilletera(EJECUTOR);

    const hashValido = "0x" + "12".repeat(32);
    await assert.rejects(
        () => adapter.presentarEvidencia(2, 0, "https://drive.google.com/file/d/ev/view", hashValido),
        /Transacción rechazada/
    );
});

test("Permisos de evidencia: pendiente, rechazado, futuro, vencido y cuenta incorrecta", async () => {
    const adapter = new MockHitoFundAdapter({ usarStorage: false });
    adapter.configurarSimulacion({ latenciaMs: 0 });
    const p1 = await adapter.obtenerProyecto(1); // Robot velocista: hitoActual = 1 (Rechazado), hito 2 (Pendiente futuro)
    const p2 = await adapter.obtenerProyecto(2); // IoT: hitoActual = 0 (Pendiente)
    const ahoraReal = Math.floor(Date.now() / 1000);

    // Hito pendiente actual -> Permite presentar
    assert.equal(puedePresentarEvidencia(p2, p2.hitos[0], 0, EJECUTOR, ahoraReal).permitido, true);

    // Hito rechazado actual -> Permite reenviar
    const evReenvio = puedePresentarEvidencia(p1, p1.hitos[1], 1, EJECUTOR, ahoraReal);
    assert.equal(evReenvio.permitido, true);
    assert.equal(evReenvio.esReenvio, true);

    // Hito futuro -> Impide presentar
    assert.equal(puedePresentarEvidencia(p1, p1.hitos[2], 2, EJECUTOR, ahoraReal).permitido, false);

    // Hito vencido -> Impide presentar
    assert.equal(puedePresentarEvidencia(p2, p2.hitos[0], 0, EJECUTOR, Number(p2.hitos[0].fechaLimite) + 10).permitido, false);

    // Cuenta incorrecta -> Impide operar
    assert.equal(puedePresentarEvidencia(p2, p2.hitos[0], 0, OTRO_EJECUTOR, ahoraReal).permitido, false);

    // Reenvío real en el adaptador Mock pasa el hito a EnRevision e incrementa intentos
    await adapter.conectarBilletera(EJECUTOR);
    const resEv = await adapter.presentarEvidencia(
        1,
        1,
        "https://drive.google.com/file/d/robot-hito2-v2/view",
        "0x" + "cd".repeat(32)
    );
    assert.equal(resEv.hito.estado, ESTADOS_HITO.EnRevision);
    assert.equal(resEv.intento, 2);

    // Mientras exista revisión vigente (EnRevision), se bloquea nueva presentación
    const p1Actualizado = await adapter.obtenerProyecto(1);
    assert.equal(puedePresentarEvidencia(p1Actualizado, p1Actualizado.hitos[1], 1, EJECUTOR, ahoraReal).permitido, false);
});

test("RealHitoFundAdapter expone la interfaz completa y ABI compatible sin simular transacciones", () => {
    const real = new RealHitoFundAdapter();
    for (const metodo of [
        "conectarBilletera",
        "desconectarBilletera",
        "obtenerCuentaActiva",
        "obtenerSaldo",
        "obtenerRol",
        "obtenerProyectos",
        "obtenerProyecto",
        "obtenerHitos",
        "crearProyecto",
        "presentarEvidencia",
        "cancelarProyecto"
    ]) {
        assert.equal(typeof real[metodo], "function", `Falta método ${metodo} en RealHitoFundAdapter`);
    }
    assert.equal(real.estaConfigurado(), false);
    assert.ok(HITOFUND_ABI_MINIMO.some((sig) => sig.includes("crearProyecto(")));
    assert.ok(HITOFUND_ABI_MINIMO.some((sig) => sig.includes("presentarEvidencia(")));
    assert.equal(real._normalizarErrorTx({ code: "ACTION_REJECTED" }).message, "Transacción rechazada por el usuario en MetaMask.");
});

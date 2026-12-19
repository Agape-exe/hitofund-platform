import test from "node:test";
import assert from "node:assert/strict";
import {
    validarProyectoYHitos,
    puedePresentarEvidencia,
    validarEnlaceDrive,
    debeInvalidarMetadatosPorCuenta,
    construirConfirmacionProyecto,
    MAX_PLAZO_REVISION_SEGUNDOS,
    MAX_HORIZONTE_SEGUNDOS
} from "../../frontend/shared/evidence/validation.js";
import { comoHitoFundError } from "../../frontend/shared/api/errores.js";
import { errorDeBilletera } from "../../frontend/shared/wallet/billetera.js";
import { crearControladorPublicacion } from "../../frontend/executor/js/estado-publicacion.js";
import { parsearMontoToken } from "../../frontend/shared/evidence/money.js";
// Interfaz común (Módulo 02). Las pruebas importan los adaptadores directamente, igual que
// tests/blockchain/, para usar una simulación en memoria con el reloj fijo (sin localStorage).
import { crearAdaptadorMock } from "../../frontend/shared/mocks/adaptador-mock.js";
import { almacenamientoEnMemoria } from "../../frontend/shared/mocks/almacenamiento.js";
import { crearAdaptadorBlockchain } from "../../frontend/shared/blockchain/adaptador-blockchain.js";
import { verificarAdaptador, METODOS_API } from "../../frontend/shared/api/interfaz.js";
import { CUENTAS } from "../../frontend/shared/mocks/datos-ejemplo.js";

const EJECUTOR = CUENTAS.ejecutor1;
const OTRO_EJECUTOR = CUENTAS.ejecutor2;
const VERIFICADOR = CUENTAS.verificador1;
const AHORA = 1_800_000_000;
const DIA = 86400;

/** Simulación nueva en memoria, sin latencia y con el reloj fijo en AHORA. */
function crearMock() {
    return crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), latenciaMs: 0, ahoraReal: () => AHORA });
}

/** Cambia de cuenta en la billetera simulada y la conecta. */
async function usarCuenta(api, direccion) {
    await api.simulacion.cambiarCuenta(direccion);
    await api.conectar();
}

async function proyectoConHitos(api, id) {
    return { ...(await api.obtenerProyecto(id)), hitos: await api.obtenerHitos(id) };
}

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

test("Publicación en la interfaz común (mock) crea proyecto en EsperandoVerificador", async () => {
    const api = crearMock();
    await usarCuenta(api, EJECUTOR);

    const res = await api.crearProyecto(
        {
            titulo: "Proyecto Test",
            categoria: "Universitario",
            verificador: VERIFICADOR,
            meta: parsearMontoToken("2400"),
            fechaLimiteAceptacion: AHORA + DIA,
            fechaLimiteFinanciacion: AHORA + 5 * DIA,
            plazoRevision: 5 * DIA,
            metadatosURI: "https://drive.google.com/file/d/test/view",
            metadatosHash: "0x" + "ab".repeat(32)
        },
        [
            { entregable: "H1", monto: parsearMontoToken("800"), fechaLimite: AHORA + 10 * DIA },
            { entregable: "H2", monto: parsearMontoToken("1600"), fechaLimite: AHORA + 20 * DIA }
        ]
    );

    const proyecto = await api.obtenerProyecto(res.id);
    assert.equal(proyecto.estado, "EsperandoVerificador");
    assert.equal(proyecto.ejecutor, EJECUTOR);
    assert.equal(proyecto.meta, 2_400_000_000n);
    // El mock no inventa hashes con forma de hash real: los marca como simulados.
    assert.equal(res.simulado, true);
    assert.match(res.hash, /^mock-tx-\d+$/);
    assert.equal(res.enlaceExplorador, null);
});

test("Transacción rechazada en el mock: lanza error, no muestra éxito y no cambia el hito", async () => {
    const api = crearMock();
    await usarCuenta(api, EJECUTOR);
    api.simulacion.rechazarSiguienteFirma();

    const hashValido = "0x" + "12".repeat(32);
    await assert.rejects(
        () => api.presentarEvidencia(6, 1, "https://drive.google.com/file/d/ev/view", hashValido),
        (err) => err.codigo === "FIRMA_RECHAZADA"
    );
    const hito = (await api.obtenerHitos(6))[1];
    assert.equal(hito.estado, "Rechazado");
    assert.equal(hito.intentos, 1);
});

test("Permisos de evidencia: pendiente, rechazado, futuro, vencido y cuenta incorrecta", async () => {
    const api = crearMock();
    const ahora = await api.obtenerTiempo();

    // Robot velocista (#2): Verificador 1 aprueba el hito 1, así el hito 2 queda Pendiente y actual.
    await usarCuenta(api, VERIFICADOR);
    await api.aprobarHito(2);
    const robot = await proyectoConHitos(api, 2);
    // Huerto (#6): hito actual = índice 1 (Rechazado); índice 2 Pendiente y futuro.
    const huerto = await proyectoConHitos(api, 6);

    // Hito pendiente actual -> Permite presentar
    const evPendiente = puedePresentarEvidencia(robot, robot.hitos[1], 1, EJECUTOR, ahora);
    assert.equal(evPendiente.permitido, true);
    assert.equal(evPendiente.esReenvio, false);

    // Hito rechazado actual -> Permite reenviar
    const evReenvio = puedePresentarEvidencia(huerto, huerto.hitos[1], 1, EJECUTOR, ahora);
    assert.equal(evReenvio.permitido, true);
    assert.equal(evReenvio.esReenvio, true);

    // Hito futuro -> Impide presentar
    assert.equal(puedePresentarEvidencia(huerto, huerto.hitos[2], 2, EJECUTOR, ahora).permitido, false);

    // Hito vencido -> Impide presentar
    assert.equal(puedePresentarEvidencia(robot, robot.hitos[1], 1, EJECUTOR, robot.hitos[1].fechaLimite + 10).permitido, false);

    // Cuenta incorrecta -> Impide operar
    assert.equal(puedePresentarEvidencia(robot, robot.hitos[1], 1, OTRO_EJECUTOR, ahora).permitido, false);

    // Reenvío real en el mock pasa el hito a EnRevision e incrementa intentos
    await usarCuenta(api, EJECUTOR);
    const resEv = await api.presentarEvidencia(
        6,
        1,
        "https://drive.google.com/file/d/huerto-hito2-v2/view",
        "0x" + "cd".repeat(32)
    );
    const evento = resEv.eventos.find((ev) => ev.nombre === "EvidenciaPresentada");
    assert.equal(evento.datos.intento, 2);
    const huertoActualizado = await proyectoConHitos(api, 6);
    assert.equal(huertoActualizado.hitos[1].estado, "EnRevision");
    assert.equal(huertoActualizado.hitos[1].intentos, 2);

    // Mientras exista revisión vigente (EnRevision), se bloquea nueva presentación
    assert.equal(puedePresentarEvidencia(huertoActualizado, huertoActualizado.hitos[1], 1, EJECUTOR, ahora).permitido, false);
});

test("Adaptadores mock y blockchain exponen la interfaz común completa sin simular transacciones en blockchain", async () => {
    // Los dos adaptadores implementan todas las funciones de la interfaz común.
    assert.doesNotThrow(() => verificarAdaptador(crearMock()));
    const blockchain = crearAdaptadorBlockchain({ obtenerProveedor: () => null, almacenamiento: null });
    assert.doesNotThrow(() => verificarAdaptador(blockchain));
    assert.equal(blockchain.simulacion, null);

    // Las escrituras que usa el ejecutor están respaldadas por la función del contrato correspondiente.
    assert.match(METODOS_API.crearProyecto, /HitoFund\.crearProyecto/);
    assert.match(METODOS_API.presentarEvidencia, /HitoFund\.presentarEvidencia/);
    assert.match(METODOS_API.cancelar, /HitoFund\.cancelar/);

    // Mientras no estén los contratos, el modo blockchain no simula éxito: lanza NO_IMPLEMENTADO.
    await assert.rejects(
        () => blockchain.crearProyecto({}, []),
        (err) => err.codigo === "NO_IMPLEMENTADO"
    );
});

test("Obs 2 y 4: invalidación de metadatos por cambio de cuenta y confirmación con monto interpretado", () => {
    const meta = { ejecutorDireccion: EJECUTOR.toLowerCase(), hash: "0x" + "ab".repeat(32) };
    assert.equal(debeInvalidarMetadatosPorCuenta(meta, EJECUTOR), false);
    assert.equal(debeInvalidarMetadatosPorCuenta(meta, OTRO_EJECUTOR), true);
    assert.equal(debeInvalidarMetadatosPorCuenta(meta, null), true);

    const texto = construirConfirmacionProyecto(
        "Robot velocista",
        "2,400",
        [
            { entregable: "CAD", monto: "800" },
            { entregable: "Prototipo", monto: "1,600.50" }
        ],
        meta.hash
    );
    assert.match(texto, /2,400 htPEN/);
    assert.match(texto, /800 htPEN/);
    assert.match(texto, /1,600\.5 htPEN/);
});

test("Obs 5: validarEnlaceDrive exige HTTPS, evita falsos dominios y advierte enlaces externos", () => {
    assert.equal(validarEnlaceDrive("http://drive.google.com/file/d/1/view").valido, false);
    assert.equal(validarEnlaceDrive("not-a-url").valido, false);

    const falso = validarEnlaceDrive("https://drive.google.com.sitio-malo.com/file");
    assert.equal(falso.valido, true);
    assert.equal(falso.esDrive, false);
    assert.ok(falso.advertencia);

    const real = validarEnlaceDrive("https://drive.google.com/file/d/1/view");
    assert.equal(real.valido, true);
    assert.equal(real.esDrive, true);
    assert.equal(real.advertencia, null);
});

test("Obs 6: errores de MetaMask y contrato traducidos a mensajes comprensibles con comoHitoFundError", () => {
    const eRechazo = comoHitoFundError(errorDeBilletera({ code: 4001 }));
    assert.equal(eRechazo.codigo, "FIRMA_RECHAZADA");
    assert.doesNotMatch(eRechazo.mensaje, /4001|ACTION_REJECTED/);

    const eSepolia = comoHitoFundError(errorDeBilletera({ code: 4902 }));
    assert.equal(eSepolia.codigo, "SEPOLIA_NO_ANADIDA");
});

test("Obs 7 y 8: categorías fuera de rango y límites máximos de fechas y plazos", () => {
    for (const catInvalida of [-1, 1.5, 4, 99, "", "Desconocida"]) {
        const d = datosBaseValidos();
        d.categoria = catInvalida;
        const r = validarProyectoYHitos(d, hitosBaseValidos(), EJECUTOR, AHORA);
        assert.equal(r.valido, false, `Debió rechazar categoría ${String(catInvalida)}`);
        assert.ok(r.erroresPorCampo.categoria);
    }

    const dPlazo = datosBaseValidos();
    dPlazo.plazoRevisionSegundos = MAX_PLAZO_REVISION_SEGUNDOS + 86400;
    const rPlazo = validarProyectoYHitos(dPlazo, hitosBaseValidos(), EJECUTOR, AHORA);
    assert.equal(rPlazo.valido, false);
    assert.ok(rPlazo.erroresPorCampo.plazoRevisionSegundos);

    const dFechaLejana = datosBaseValidos();
    const hLejanos = hitosBaseValidos();
    hLejanos[2].fechaLimite = AHORA + MAX_HORIZONTE_SEGUNDOS + 86400;
    const rFecha = validarProyectoYHitos(dFechaLejana, hLejanos, EJECUTOR, AHORA);
    assert.equal(rFecha.valido, false);
    assert.ok(rFecha.erroresPorCampo.hito_2_fecha);
});

test("NEW-03: validarEnlaceDrive rechaza credenciales embebidas, HTTP y dominios falsos", () => {
    assert.equal(validarEnlaceDrive("https://drive.google.com/file/d/123/view").esDrive, true);
    assert.equal(validarEnlaceDrive("https://docs.google.com/document/d/123/edit").esDrive, true);
    assert.equal(validarEnlaceDrive("http://drive.google.com/file/d/123/view").valido, false);
    assert.equal(validarEnlaceDrive("https://user:pass@drive.google.com/file/d/123/view").valido, false);
    assert.equal(validarEnlaceDrive("https://user@drive.google.com/file/d/123/view").valido, false);

    const subFalso = validarEnlaceDrive("https://drive.google.com.ejemplo.com/file/d/123/view");
    assert.equal(subFalso.esDrive, false);
    assert.ok(subFalso.advertencia);

    const fakePrefix = validarEnlaceDrive("https://fakedrive.google.com/file/d/123/view");
    assert.equal(fakePrefix.esDrive, false);
    assert.ok(fakePrefix.advertencia);
});

test("NEW-01: máquina de estados de publicación ante rechazo, timeout RPC, status 0, status 1, doble clic y consulta de hash", async () => {
    const HASH_TX = "0x" + "de".repeat(32);

    // 1. Rechazo de firma / error antes de emitir -> permite reintentar
    const c1 = crearControladorPublicacion();
    const rRechazo = await c1.publicar(async () => {
        throw Object.assign(new Error("user rejected"), { codigo: "FIRMA_RECHAZADA" });
    });
    assert.equal(rRechazo.estado, "inicial");
    assert.equal(rRechazo.puedeReintentar, true);
    assert.equal(c1.puedeEnviar(), true);

    // 2. Transacción emitida y tx.wait() produce timeout / desconexión RPC -> conserva hash y bloquea nuevo envío
    const c2 = crearControladorPublicacion();
    let enviosC2 = 0;
    const rTimeout = await c2.publicar(async (alEnviar) => {
        enviosC2 += 1;
        alEnviar(HASH_TX);
        alEnviar(HASH_TX); // idempotente
        throw new Error("RPC timeout while waiting for receipt");
    });
    assert.equal(rTimeout.estado, "incierta");
    assert.equal(rTimeout.txHash, HASH_TX);
    assert.equal(rTimeout.puedeReintentar, false);
    assert.equal(c2.puedeEnviar(), false);

    // Segundo clic durante estado incierto no genera otra transacción
    const rBloqueado = await c2.publicar(async () => { enviosC2 += 1; return { id: 99 }; });
    assert.equal(rBloqueado.bloqueado, true);
    assert.equal(enviosC2, 1);
    assert.equal(c2.obtenerEstado().txHash, HASH_TX);

    // Consulta posterior del hash en historial sin provocar nueva publicación
    const checkPendiente = await c2.consultarEstadoPendiente(async () => []);
    assert.equal(checkPendiente.encontrado, false);
    assert.equal(c2.puedeEnviar(), false);

    const checkConfirmado = await c2.consultarEstadoPendiente(async () => [
        { nombre: "ProyectoCreado", hashTx: HASH_TX, idProyecto: 7 }
    ]);
    assert.equal(checkConfirmado.encontrado, true);
    assert.equal(checkConfirmado.estado, "confirmada");
    assert.equal(checkConfirmado.proyectoId, 7);
    assert.equal(enviosC2, 1);

    // 3. Transacción confirmada con status 0 / reversión de contrato -> permite reintento seguro
    const c3 = crearControladorPublicacion();
    const rStatus0 = await c3.publicar(async (alEnviar) => {
        alEnviar(HASH_TX);
        throw { origen: "contrato", codigo: "ESTADO_NO_PERMITIDO", mensaje: "Acción no permitida" };
    });
    assert.equal(rStatus0.estado, "revertida");
    assert.equal(rStatus0.puedeReintentar, true);
    assert.equal(c3.puedeEnviar(), true);

    // 4. Doble clic simultáneo y confirmación exitosa con status 1
    const c4 = crearControladorPublicacion();
    let enviosC4 = 0;
    const promesa1 = c4.publicar(async (alEnviar) => {
        enviosC4 += 1;
        alEnviar(HASH_TX);
        await new Promise((r) => setTimeout(r, 15));
        return { id: 10, hash: HASH_TX };
    });
    const promesa2 = c4.publicar(async () => { enviosC4 += 1; return { id: 11 }; });
    const [res1, res2] = await Promise.all([promesa1, promesa2]);
    assert.equal(res1.estado, "confirmada");
    assert.equal(res1.proyectoId, 10);
    assert.equal(res2.bloqueado, true);
    assert.equal(enviosC4, 1);
    assert.equal(c4.puedeEnviar(), false);
});

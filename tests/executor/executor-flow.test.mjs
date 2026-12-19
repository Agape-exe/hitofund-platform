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
import { crearControladorPublicacion, ejecutarFlujoPublicacion } from "../../frontend/executor/js/estado-publicacion.js";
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
    const blockchain = crearAdaptadorBlockchain({
        obtenerProveedor: () => null,
        almacenamiento: null,
        contratos: { hitoFund: "", token: "", bloqueDespliegue: 0, rpcLectura: "" }
    });
    assert.doesNotThrow(() => verificarAdaptador(blockchain));
    assert.equal(blockchain.simulacion, null);

    // Las escrituras que usa el ejecutor están respaldadas por la función del contrato correspondiente.
    assert.match(METODOS_API.crearProyecto, /HitoFund\.crearProyecto/);
    assert.match(METODOS_API.presentarEvidencia, /HitoFund\.presentarEvidencia/);
    assert.match(METODOS_API.cancelar, /HitoFund\.cancelar/);

    // Con una configuración sin contratos, el modo blockchain lanza NO_IMPLEMENTADO.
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

    // Consulta posterior del hash en recibo sin provocar nueva publicación
    const checkPendiente = await c2.consultarEstadoPendiente(async () => ({ estado: "pendiente", status: null }));
    assert.equal(checkPendiente.encontrado, false);
    assert.equal(c2.puedeEnviar(), false);

    const checkConfirmado = await c2.consultarEstadoPendiente(async () => ({
        estado: "confirmada",
        status: 1,
        idProyecto: 7
    }));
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

test("AUD-3-01: concurrencia durante obtenerCuenta(), ahoraCadena(), tx.wait() y errores sin sobrescribir UI", async () => {
    const deferred = () => {
        let resolve, reject;
        const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
        return { promise, resolve, reject };
    };

    const crearUiMock = () => ({
        bloqueos: 0,
        confirmadas: 0,
        inciertas: 0,
        errores: 0,
        validaciones: 0,
        botonDeshabilitado: false,
        ultimoEstado: "inicial"
    });

    const correr = (c, ui, overrides) => ejecutarFlujoPublicacion({
        controlador: c,
        obtenerCuenta: overrides.obtenerCuenta || (async () => EJECUTOR),
        obtenerTiempo: overrides.obtenerTiempo || (async () => 1800000000),
        validarYConfirmar: overrides.validarYConfirmar || (async () => ({ ok: true, datosProyecto: {}, hitos: [] })),
        enviarTransaccion: overrides.enviarTransaccion || (async () => ({ id: 1, hash: "0x" + "aa".repeat(32) })),
        onBloqueoInicial: () => { ui.bloqueos += 1; ui.botonDeshabilitado = true; },
        onValidacionFallida: () => { ui.validaciones += 1; ui.botonDeshabilitado = false; },
        onCanceladoUsuario: () => { ui.botonDeshabilitado = false; },
        onConfirmada: async () => { ui.confirmadas += 1; ui.ultimoEstado = "confirmada"; },
        onIncierta: () => { ui.inciertas += 1; ui.ultimoEstado = "incierta"; },
        onErrorReintentable: () => { ui.errores += 1; ui.botonDeshabilitado = false; ui.ultimoEstado = "error"; }
    });

    // Prueba 1: Dos llamadas simultáneas mientras obtenerCuenta() está pendiente
    const c1 = crearControladorPublicacion();
    const ui1 = crearUiMock();
    const dCuenta = deferred();
    const p1 = correr(c1, ui1, { obtenerCuenta: () => dCuenta.promise });
    const p2 = correr(c1, ui1, {}); // segunda llamada concurrente
    assert.equal(ui1.bloqueos, 1);
    assert.equal(ui1.botonDeshabilitado, true);
    dCuenta.resolve(EJECUTOR);
    const [r1a, r1b] = await Promise.all([p1, p2]);
    assert.equal(r1a.estado, "confirmada");
    assert.equal(r1b.bloqueado, true);
    assert.equal(ui1.confirmadas, 1);
    assert.equal(ui1.errores, 0);

    // Prueba 2: Concurrencia durante ahoraCadena()
    const c2 = crearControladorPublicacion();
    const ui2 = crearUiMock();
    const dTiempo = deferred();
    const p2a = correr(c2, ui2, { obtenerTiempo: () => dTiempo.promise });
    await new Promise((r) => setTimeout(r, 5));
    const p2b = correr(c2, ui2, {});
    dTiempo.resolve(1800000000);
    const [r2a, r2b] = await Promise.all([p2a, p2b]);
    assert.equal(r2a.estado, "confirmada");
    assert.equal(r2b.bloqueado, true);
    assert.equal(ui2.confirmadas, 1);

    // Prueba 3 y 5: Concurrencia durante tx.wait() (la 2da llamada no libera el bloqueo ni sobrescribe UI)
    const c3 = crearControladorPublicacion();
    const ui3 = crearUiMock();
    const dWait = deferred();
    let txsEnviadas = 0;
    const HASH3 = "0x" + "bb".repeat(32);
    const p3a = correr(c3, ui3, {
        enviarTransaccion: async (_d, _h, alEnviar) => {
            txsEnviadas += 1;
            alEnviar(HASH3);
            return dWait.promise;
        }
    });
    await new Promise((r) => setTimeout(r, 5));
    const p3b = correr(c3, ui3, {
        obtenerCuenta: async () => { throw new Error("No debe ejecutarse"); }
    });
    const r3b = await p3b;
    assert.equal(r3b.bloqueado, true);
    assert.equal(ui3.errores, 0);
    assert.equal(ui3.botonDeshabilitado, true);
    dWait.resolve({ id: 42, hash: HASH3 });
    const r3a = await p3a;
    assert.equal(r3a.estado, "confirmada");
    assert.equal(txsEnviadas, 1);
    assert.equal(c3.obtenerEstado().txHash, HASH3);

    // Prueba 4: Error de la primera operación antes del envío libera el bloqueo y permite reintentar
    const c4 = crearControladorPublicacion();
    const ui4 = crearUiMock();
    const r4a = await correr(c4, ui4, {
        enviarTransaccion: async () => { throw { codigo: "FIRMA_RECHAZADA", mensaje: "Rechazada" }; }
    });
    assert.equal(r4a.puedeReintentar, true);
    assert.equal(ui4.botonDeshabilitado, false);
    assert.equal(c4.puedeEnviar(), true);

    // Prueba 6: Transacción incierta tras timeout de tx.wait() mantiene bloqueo y hash
    const c5 = crearControladorPublicacion();
    const ui5 = crearUiMock();
    const r5 = await correr(c5, ui5, {
        enviarTransaccion: async (_d, _h, alEnviar) => {
            alEnviar(HASH3);
            throw new Error("RPC timeout");
        }
    });
    assert.equal(r5.estado, "incierta");
    assert.equal(ui5.inciertas, 1);
    assert.equal(ui5.botonDeshabilitado, true);
    assert.equal(c5.obtenerEstado().txHash, HASH3);
});

test("AUD-3-02: Mock y controlador distinguen pendiente, status 1, status 0, desconocida, error RPC, red incorrecta y consultas repetidas", async () => {
    const adapter = crearAdaptadorMock({ almacenamiento: almacenamientoEnMemoria(), ahoraReal: () => 1800000000 });
    await adapter.simulacion.cambiarCuenta(EJECUTOR);
    await adapter.conectar();
    const historialAntes = await adapter.obtenerHistorial();

    // Sin hash o hash inválido -> rechazado de forma segura
    await assert.rejects(() => adapter.obtenerEstadoTransaccion(""), (e) => e.codigo === "FORMATO_INVALIDO");
    await assert.rejects(() => adapter.obtenerEstadoTransaccion("0x123"), (e) => e.codigo === "FORMATO_INVALIDO");

    const HASH_DEMO_TX = "0x" + "cc".repeat(32);

    // 1. Pendiente -> continúa incierta
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, { estado: "pendiente", status: null, idProyecto: null });
    const ctrl = crearControladorPublicacion();
    await ctrl.publicar(async (alEnviar) => { alEnviar(HASH_DEMO_TX); throw new Error("timeout"); });
    const resPend = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resPend.estado, "incierta");
    assert.equal(ctrl.puedeEnviar(), false);

    // 2. Desconocida (no encontrada) -> continúa incierta
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, { estado: "desconocida", status: null, idProyecto: null });
    const resDesc = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resDesc.estado, "incierta");
    assert.equal(ctrl.puedeEnviar(), false);

    // 3. Error RPC -> continúa incierta
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, new Error("RPC down"));
    const resErr = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resErr.estado, "incierta");
    assert.equal(ctrl.puedeEnviar(), false);

    // 4. Red incorrecta -> continúa incierta
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, null);
    await adapter.simulacion.simularRed(1);
    const resRed = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resRed.estado, "incierta");
    assert.equal(resRed.error.codigo, "RED_INCORRECTA");
    assert.equal(ctrl.puedeEnviar(), false);
    await adapter.simulacion.simularRed(11155111);

    // 5. Consulta repetida con recibo status 1 -> confirmada sin generar otra publicación
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, { estado: "confirmada", status: 1, idProyecto: 8 });
    const resOk = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resOk.estado, "confirmada");
    assert.equal(resOk.proyectoId, 8);
    assert.equal(ctrl.puedeEnviar(), false);

    // 6. Recibo status 0 -> revertida y permite reintento seguro
    const ctrl2 = crearControladorPublicacion();
    await ctrl2.publicar(async (alEnviar) => { alEnviar(HASH_DEMO_TX); throw new Error("timeout"); });
    adapter.simulacion.simularEstadoTransaccion(HASH_DEMO_TX, { estado: "revertida", status: 0, idProyecto: null });
    const resRev = await ctrl2.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resRev.estado, "revertida");
    assert.equal(resRev.puedeReintentar, true);
    assert.equal(ctrl2.puedeEnviar(), true);

    // La consulta directa no alteró proyectos ni historial
    const historialDespues = await adapter.obtenerHistorial();
    assert.equal(historialDespues.length, historialAntes.length);
});

test("AUD-4-02 / AUD-4-03: status 1 sin evento ProyectoCreado bloquea republicación y mantiene compatibilidad Mock", async () => {
    const adapter = crearAdaptadorMock({
        almacenamiento: almacenamientoEnMemoria(),
        ahoraReal: () => 1800000000
    });
    await adapter.simulacion.cambiarCuenta(EJECUTOR);
    await adapter.conectar();
    const HASH_SIN_EVENTO = "0x" + "ee".repeat(32);

    // Prueba 8: status === 1 sin evento ProyectoCreado mantiene el envío bloqueado y conserva el hash
    adapter.simulacion.simularEstadoTransaccion(HASH_SIN_EVENTO, {
        estado: "confirmada_sin_evento",
        status: 1,
        bloque: 200,
        idProyecto: null
    });

    const ctrl = crearControladorPublicacion();
    await ctrl.publicar(async (alEnviar) => {
        alEnviar(HASH_SIN_EVENTO);
        throw new Error("timeout");
    });
    assert.equal(ctrl.puedeEnviar(), false);

    const resSinEvento = await ctrl.consultarEstadoPendiente((h) => adapter.obtenerEstadoTransaccion(h));
    assert.equal(resSinEvento.estado, "confirmada_sin_evento");
    assert.equal(resSinEvento.puedeReintentar, false);
    assert.equal(resSinEvento.proyectoId, null);
    assert.equal(ctrl.puedeEnviar(), false);
    assert.equal(ctrl.obtenerEstado().txHash, HASH_SIN_EVENTO);

    const segundoIntento = await ctrl.publicar(async () => ({ idProyecto: 999 }));
    assert.equal(segundoIntento.bloqueado, true);

    // Prueba 9: Compatibilidad Mock cuando existe evento distinto de ProyectoCreado en ese txHash
    adapter.simulacion.simularEstadoTransaccion(HASH_SIN_EVENTO, null);
    let hashFaucet = "";
    await adapter.solicitarFaucet({ alEnviar: (h) => { hashFaucet = h; } });
    assert.ok(hashFaucet, "solicitarFaucet debe emitir hashTx en el mock");
    const estadoMockSinProyecto = await adapter.obtenerEstadoTransaccion(hashFaucet);
    assert.equal(estadoMockSinProyecto.estado, "confirmada_sin_evento");
    assert.equal(estadoMockSinProyecto.status, 1);
    assert.equal(estadoMockSinProyecto.idProyecto, null);
});

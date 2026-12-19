import test from "node:test";
import assert from "node:assert/strict";
import { crearAdaptadorBlockchain } from "../../frontend/shared/blockchain/adaptador-blockchain.js";
import { verificarAdaptador } from "../../frontend/shared/api/interfaz.js";

function crearStorageMemoria() {
    const mapa = new Map();
    return {
        getItem: (k) => mapa.get(k) ?? null,
        setItem: (k, v) => mapa.set(k, String(v)),
        removeItem: (k) => mapa.delete(k)
    };
}

const EJECUTOR = "0x1111111111111111111111111111111111111111";
const VERIFICADOR = "0x3333333333333333333333333333333333333333";
const CONTRATO_DEMO = "0xaaaa000000000000000000000000000000000001";
const TOKEN_DEMO = "0xbbbb000000000000000000000000000000000002";
const HASH_DEMO = "0x" + "ab".repeat(32);
const TX_HASH = "0x" + "cd".repeat(32);

function crearProveedorMock({ chainId = "0xaa36a7", cuentas = [EJECUTOR] } = {}) {
    const oyentes = {};
    return {
        chainId,
        cuentas,
        on(ev, fn) { (oyentes[ev] ??= []).push(fn); },
        emitir(ev, val) { (oyentes[ev] ?? []).forEach((fn) => fn(val)); },
        async request({ method }) {
            if (method === "eth_requestAccounts" || method === "eth_accounts") return this.cuentas;
            if (method === "eth_chainId") return this.chainId;
            if (method === "wallet_switchEthereumChain") { this.chainId = "0xaa36a7"; return null; }
            throw Object.assign(new Error("Método no soportado"), { code: -32601 });
        }
    };
}

class ProveedorContratosMock {
    async getNetwork() { return { chainId: 11155111n }; }
    async getCode() { return "0x6000"; }
}

class ContratoValidacionMock {
    async token() { return TOKEN_DEMO; }
    async decimals() { return 6n; }
    async symbol() { return "htPEN"; }
}

function crearEthersMock({ modoFallo = null, logsCreacion, logsApproval = [], alConsultarTotal = () => {}, validacion = {} } = {}) {
    const registrar = (llamada) => validacion.llamadas?.push(llamada);
    class FakeInterface {
        parseLog(log) { return log._parsed ?? null; }
    }
    class FakeProvider extends ProveedorContratosMock {
        async getNetwork() { registrar("red"); return { chainId: validacion.red ?? 11155111n }; }
        async getCode(dir) {
            registrar(`codigo:${dir}`);
            if (validacion.errorRpc) throw validacion.errorRpc;
            return validacion.sinCodigo === dir ? "0x" : super.getCode();
        }
        async getSigner() { return { getAddress: async () => EJECUTOR }; }
        async getBlock() { return { timestamp: 1800000100 }; }
    }
    class FakeContract extends ContratoValidacionMock {
        async token() { registrar("token()"); return validacion.tokenVinculado ?? super.token(); }
        async decimals() { registrar("decimals()"); return validacion.decimales ?? super.decimals(); }
        async symbol() { registrar("symbol()"); return validacion.simbolo ?? super.symbol(); }
        async balanceOf() { registrar("balanceOf"); return 5000_000000n; }
        async allowance() { registrar("allowance"); return 100n; }
        async puedeUsarFaucet() { registrar("puedeUsarFaucet"); return true; }
        async proximoFaucet() { return 0n; }
        async CANTIDAD_FAUCET() { return 5000_000000n; }
        async totalProyectos() { alConsultarTotal(); return 42n; }
        async obtenerProyecto(id) {
            registrar("obtenerProyecto");
            return {
                id,
                ejecutor: EJECUTOR,
                verificador: VERIFICADOR,
                titulo: "Robot Sepolia Test",
                categoria: 1n,
                meta: 2400_000000n,
                recaudado: 2400_000000n,
                pagado: 0n,
                fechaLimiteAceptacion: 1800010000n,
                fechaLimiteFinanciacion: 1800020000n,
                plazoRevision: 432000n,
                metadatosURI: "https://drive.google.com/file/d/meta/view",
                metadatosHash: HASH_DEMO,
                estado: 2n, // EnEjecucion
                hitoActual: 0n,
                cantidadHitos: 1n,
                saldoReembolsable: 0n,
                totalReembolsado: 0n,
                creadoEn: 1800000000n
            };
        }
        async obtenerHitos() {
            return [{
                entregable: "Planos CAD",
                monto: 2400_000000n,
                fechaLimite: 1800030000n,
                estado: 0n,
                evidenciaURI: "",
                evidenciaHash: "0x" + "00".repeat(32),
                fechaEnvio: 0n,
                motivoRechazo: "",
                intentos: 0n
            }];
        }
        async crearProyecto() {
            registrar("crearProyecto");
            if (modoFallo === "rechazo") throw Object.assign(new Error("user rejected"), { code: "ACTION_REJECTED" });
            if (modoFallo === "revert") throw Object.assign(new Error("revert"), { reason: "Solo el ejecutor" });
            return {
                hash: TX_HASH,
                wait: async () => ({
                    status: 1,
                    blockNumber: 12345,
                    hash: TX_HASH,
                    logs: logsCreacion ?? [{
                        address: CONTRATO_DEMO,
                        _parsed: {
                            name: "ProyectoCreado",
                            args: { id: 1n, ejecutor: EJECUTOR, verificador: VERIFICADOR, meta: 2400_000000n, categoria: 1n }
                        }
                    }]
                })
            };
        }
        async presentarEvidencia() {
            if (modoFallo === "rechazo") throw Object.assign(new Error("user rejected"), { code: 4001 });
            return {
                hash: TX_HASH,
                wait: async () => ({
                    status: 1,
                    blockNumber: 12346,
                    hash: TX_HASH,
                    logs: [{
                        address: CONTRATO_DEMO,
                        _parsed: {
                            name: "EvidenciaPresentada",
                            args: { id: 1n, indiceHito: 0n, enlace: "https://drive.google.com/file/d/ev/view", hash: HASH_DEMO, intento: 1n }
                        }
                    }]
                })
            };
        }
        async approve() {
            registrar("approve");
            return { hash: TX_HASH, wait: async () => ({ status: 1, blockNumber: 12347, hash: TX_HASH, logs: logsApproval }) };
        }
        async faucet() {
            registrar("faucet");
            return { hash: TX_HASH, wait: async () => ({ status: 1, blockNumber: 12348, hash: TX_HASH, logs: [] }) };
        }
    }
    return async () => ({
        BrowserProvider: FakeProvider,
        JsonRpcProvider: FakeProvider,
        Contract: FakeContract,
        Interface: FakeInterface
    });
}

const DATOS_CREACION = {
    titulo: "Test", categoria: "Social", verificador: VERIFICADOR, meta: 1000n,
    fechaLimiteAceptacion: 1800010000, fechaLimiteFinanciacion: 1800020000, plazoRevision: 86400,
    metadatosURI: "https://example.com/metadata.json", metadatosHash: HASH_DEMO
};
const HITOS_CREACION = [{ entregable: "H1", monto: 1000n, fechaLimite: 1800030000 }];

test("Riesgo 1: crearProyecto conserva el hash si el recibo confirmado carece de ProyectoCreado", async () => {
    const prov = crearProveedorMock();
    let consultasTotal = 0;
    let hashEnviado;
    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock({ logsCreacion: [], alConsultarTotal: () => { consultasTotal++; } }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO }
    });

    await assert.rejects(() => api.crearProyecto(DATOS_CREACION, HITOS_CREACION, {
        alEnviar: (hash) => { hashEnviado = hash; }
    }), (error) => {
        assert.equal(error.origen, "adaptador");
        assert.equal(error.hash, TX_HASH);
        assert.match(error.mensaje, /ProyectoCreado/);
        assert.ok(error.mensaje.includes(TX_HASH));
        assert.match(error.mensaje, /Etherscan/);
        return true;
    });
    assert.equal(hashEnviado, TX_HASH);
    assert.equal(consultasTotal, 0);
});

test("Riesgo 2: ejecutarTx solo interpreta eventos del contrato correspondiente, sin distinguir mayúsculas", async () => {
    const prov = crearProveedorMock();
    const OTRO_CONTRATO = "0x9999999999999999999999999999999999999999";
    const logCreacion = (address, id) => ({ address, _parsed: { name: "ProyectoCreado", args: { id } } });
    const logApproval = (address, value) => ({ address, _parsed: { name: "Approval", args: { value } } });
    const mayusculas = (dir) => "0x" + dir.slice(2).toUpperCase();
    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock({
            logsCreacion: [logCreacion(OTRO_CONTRATO, 99n), logCreacion(TOKEN_DEMO, 98n),
                logCreacion(undefined, 97n), logCreacion(mayusculas(CONTRATO_DEMO), 7n)],
            logsApproval: [logApproval(CONTRATO_DEMO, 99n), logApproval(OTRO_CONTRATO, 98n),
                logApproval("malformada", 97n), logApproval(mayusculas(TOKEN_DEMO), 25n)]
        }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO }
    });

    const creacion = await api.crearProyecto(DATOS_CREACION, HITOS_CREACION);
    assert.equal(creacion.id, 7);
    assert.deepEqual(creacion.eventos.map((e) => e.datos.id), [7]);
    const autorizacion = await api.autorizarTokens(25n);
    assert.deepEqual(autorizacion.eventos.map((e) => e.datos.value), [25n]);
});

function apiParaValidacion(validacion, contratos = { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, rpcLectura: "https://rpc.example" }, proveedor = crearProveedorMock()) {
    return crearAdaptadorBlockchain({
        obtenerProveedor: () => proveedor,
        ethers: crearEthersMock({ validacion }),
        almacenamiento: crearStorageMemoria(),
        contratos
    });
}

test("Riesgo 3: las lecturas y escrituras bloquean configuraciones incompatibles en Sepolia", async () => {
    const casos = [
        [{ sinCodigo: CONTRATO_DEMO }, /hitoFund.*código/i],
        [{ sinCodigo: TOKEN_DEMO }, /token.*código/i],
        [{ tokenVinculado: VERIFICADOR }, /HitoFund\.token\(\)/],
        [{ decimales: 18n }, /6 decimales/],
        [{ simbolo: "PEN" }, /htPEN/]
    ];
    for (const [config, mensaje] of casos) {
        const validacion = { ...config, llamadas: [] };
        const api = apiParaValidacion(validacion);
        for (const operar of [() => api.obtenerProyecto(1), () => api.obtenerAllowance(),
            () => api.crearProyecto(DATOS_CREACION, HITOS_CREACION), () => api.autorizarTokens(25n)]) {
            await assert.rejects(operar, (error) => {
                assert.equal(error.origen, "adaptador");
                assert.match(error.mensaje, mensaje);
                return true;
            });
        }
        assert.ok(!validacion.llamadas.some((l) => ["obtenerProyecto", "allowance", "crearProyecto", "approve"].includes(l)));
    }
});

test("Riesgo 3: saldo, estado y faucet solo validan el token, incluso sin HitoFund", async () => {
    const validacion = { llamadas: [], sinCodigo: CONTRATO_DEMO };
    const api = apiParaValidacion(validacion, { hitoFund: "", token: TOKEN_DEMO });
    assert.equal(await api.obtenerSaldoToken(), 5000_000000n);
    assert.equal((await api.estadoFaucet()).puedeUsar, true);
    assert.equal((await api.solicitarFaucet()).hash, TX_HASH);
    assert.deepEqual(validacion.llamadas.filter((l) => l.startsWith("codigo:") || l.endsWith("()")),
        [`codigo:${TOKEN_DEMO}`, "decimals()", "symbol()"]);
    await assert.rejects(() => api.obtenerAllowance(), { codigo: "NO_IMPLEMENTADO" });
    await assert.rejects(() => api.autorizarTokens(25n), { codigo: "NO_IMPLEMENTADO" });

    const invalido = apiParaValidacion({ decimales: 18n }, { token: TOKEN_DEMO });
    await assert.rejects(() => invalido.obtenerSaldoToken(), /6 decimales/);
    await assert.rejects(() => invalido.estadoFaucet(), /6 decimales/);
    await assert.rejects(() => invalido.solicitarFaucet(), /6 decimales/);
});

test("Riesgo 3: comparte verificaciones exitosas entre operaciones simultáneas, lecturas y escrituras", async () => {
    const validacion = { llamadas: [], tokenVinculado: TOKEN_DEMO.toUpperCase().replace("0X", "0x") };
    const api = apiParaValidacion(validacion);
    await Promise.all([api.obtenerSaldoToken(), api.obtenerProyecto(1), api.obtenerAllowance()]);
    await api.autorizarTokens(25n);
    await api.crearProyecto(DATOS_CREACION, HITOS_CREACION);
    const comprobaciones = validacion.llamadas.filter((l) => l === "red" || l.startsWith("codigo:") || l.endsWith("()"));
    assert.deepEqual(comprobaciones.sort(), ["red", `codigo:${TOKEN_DEMO}`, `codigo:${CONTRATO_DEMO}`, "decimals()", "symbol()", "token()"].sort());
});

test("Riesgo 3: reintenta una verificación fallida por configuración o RPC", async () => {
    const validacion = { llamadas: [], errorRpc: new Error("RPC timeout"), simbolo: "PEN", tokenVinculado: VERIFICADOR };
    const api = apiParaValidacion(validacion);
    await assert.rejects(() => api.obtenerSaldoToken(), /RPC timeout/);
    delete validacion.errorRpc;
    await assert.rejects(() => api.obtenerSaldoToken(), /htPEN/);
    validacion.simbolo = "htPEN";
    assert.equal(await api.obtenerSaldoToken(), 5000_000000n);
    await assert.rejects(() => api.obtenerProyecto(1), /HitoFund\.token\(\)/);
    validacion.tokenVinculado = TOKEN_DEMO;
    assert.equal((await api.obtenerProyecto(1)).id, 1);
    assert.equal(validacion.llamadas.filter((l) => l === `codigo:${TOKEN_DEMO}`).length, 3);
    assert.equal(validacion.llamadas.filter((l) => l === "token()").length, 2);
});

test("Riesgo 3: las lecturas públicas verifican Sepolia y los contratos mediante su propio proveedor", async () => {
    const validacion = { llamadas: [], red: 1n };
    const api = apiParaValidacion(validacion, { token: TOKEN_DEMO, rpcLectura: "https://rpc.example" }, null);
    await assert.rejects(() => api.obtenerSaldoToken(EJECUTOR), { codigo: "RED_INCORRECTA" });
    validacion.red = 11155111n;
    assert.equal(await api.obtenerSaldoToken(EJECUTOR), 5000_000000n);
    assert.ok(validacion.llamadas.includes(`codigo:${TOKEN_DEMO}`));
});

test("Riesgo 3: una verificación exitosa no se reutiliza con otro proveedor ni otra dirección", async () => {
    const validacion = { llamadas: [] };
    let proveedor = crearProveedorMock();
    const contratos = { token: TOKEN_DEMO, rpcLectura: "https://rpc.example" };
    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => proveedor,
        ethers: crearEthersMock({ validacion }),
        almacenamiento: crearStorageMemoria(),
        contratos
    });
    await api.obtenerSaldoToken(EJECUTOR);

    proveedor = null;
    validacion.sinCodigo = TOKEN_DEMO;
    await assert.rejects(() => api.obtenerSaldoToken(EJECUTOR), /token.*código/i);
    delete validacion.sinCodigo;
    await api.obtenerSaldoToken(EJECUTOR);

    contratos.token = VERIFICADOR;
    validacion.sinCodigo = VERIFICADOR;
    await assert.rejects(() => api.obtenerSaldoToken(EJECUTOR), /token.*código/i);
    assert.equal(validacion.llamadas.filter((l) => l === `codigo:${TOKEN_DEMO}`).length, 3);
    assert.equal(validacion.llamadas.filter((l) => l === `codigo:${VERIFICADOR}`).length, 1);
});

test("Adaptador blockchain sin direcciones desplegadas informa NO_IMPLEMENTADO sin simular éxito", async () => {
    const prov = crearProveedorMock({ cuentas: [] });
    const api = verificarAdaptador(crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock(),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: "", token: "", bloqueDespliegue: 0, rpcLectura: "" }
    }));

    await assert.rejects(() => api.obtenerProyecto(1), {
        codigo: "NO_IMPLEMENTADO",
        detalle: "Falta la dirección desplegada de hitoFund en Sepolia (frontend/config/contratos.js)."
    });
    await assert.rejects(() => api.obtenerSaldoToken(), {
        codigo: "NO_IMPLEMENTADO",
        detalle: "Falta la dirección desplegada de token en Sepolia (frontend/config/contratos.js)."
    });

    const crearConToken = (proveedor, token = TOKEN_DEMO) => crearAdaptadorBlockchain({
        obtenerProveedor: () => proveedor,
        ethers: crearEthersMock(),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token, rpcLectura: "https://rpc.example" }
    });
    const sinMetaMask = crearConToken(null);
    await assert.rejects(() => sinMetaMask.obtenerSaldoToken(), { codigo: "SIN_BILLETERA" });
    assert.equal(await sinMetaMask.obtenerSaldoToken(EJECUTOR), 5000_000000n);
    await assert.rejects(() => crearConToken(prov).obtenerSaldoToken(), { codigo: "BILLETERA_NO_CONECTADA" });
    await assert.rejects(() => crearConToken(null, "").obtenerAllowance(), {
        codigo: "NO_IMPLEMENTADO",
        detalle: "Falta la dirección desplegada de token en Sepolia (frontend/config/contratos.js)."
    });
});

test("Adaptador blockchain ejecuta crearProyecto, presentarEvidencia y lecturas con ethers simulado", async () => {
    const prov = crearProveedorMock();
    const api = verificarAdaptador(crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock(),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    }));

    let hashPendiente = null;
    let datosNotificados = 0;
    api.escuchar("datos", () => { datosNotificados += 1; });

    const saldo = await api.obtenerSaldoToken();
    assert.equal(saldo, 5000_000000n);

    const p = await api.obtenerProyecto(1);
    assert.equal(p.estado, "EnEjecucion");
    assert.equal(p.categoria, "Universitario");
    assert.equal(p.meta, 2400_000000n);

    const resCrear = await api.crearProyecto({
        titulo: "Robot Sepolia",
        categoria: "Universitario",
        verificador: VERIFICADOR,
        meta: 2400_000000n,
        fechaLimiteAceptacion: 1800010000,
        fechaLimiteFinanciacion: 1800020000,
        plazoRevision: 432000,
        metadatosURI: "https://drive.google.com/file/d/m/view",
        metadatosHash: HASH_DEMO
    }, [{ entregable: "CAD", monto: 2400_000000n, fechaLimite: 1800030000 }], {
        alEnviar: (h) => { hashPendiente = h; }
    });

    assert.equal(hashPendiente, TX_HASH);
    assert.equal(resCrear.id, 1);
    assert.equal(resCrear.simulado, false);
    assert.equal(resCrear.eventos[0].nombre, "ProyectoCreado");
    assert.equal(datosNotificados, 1);

    const resEv = await api.presentarEvidencia(1, 0, "https://drive.google.com/file/d/ev/view", HASH_DEMO);
    assert.equal(resEv.eventos[0].nombre, "EvidenciaPresentada");
    assert.equal(datosNotificados, 2);
});

test("Adaptador blockchain traduce firma rechazada, revert de contrato y red incorrecta", async () => {
    const prov = crearProveedorMock();
    const apiRechazo = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock({ modoFallo: "rechazo" }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    });
    await assert.rejects(
        () => apiRechazo.presentarEvidencia(1, 0, "https://drive.google.com/file/d/ev/view", HASH_DEMO),
        (e) => e.codigo === "FIRMA_RECHAZADA"
    );

    const apiRevert = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock({ modoFallo: "revert" }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    });
    await assert.rejects(
        () => apiRevert.crearProyecto({
            titulo: "Test", categoria: "Social", verificador: VERIFICADOR, meta: 1000n,
            fechaLimiteAceptacion: 1800010000, fechaLimiteFinanciacion: 1800020000, plazoRevision: 86400,
            metadatosURI: "https://drive.google.com/file/d/m/view", metadatosHash: HASH_DEMO
        }, [{ entregable: "H1", monto: 1000n, fechaLimite: 1800030000 }]),
        (e) => e.codigo === "SOLO_EJECUTOR" && e.origen === "contrato"
    );

    prov.chainId = "0x1";
    await assert.rejects(
        () => apiRevert.presentarEvidencia(1, 0, "https://drive.google.com/file/d/ev/view", HASH_DEMO),
        (e) => e.codigo === "RED_INCORRECTA"
    );
});

test("Adaptador blockchain detecta cambios de cuenta y de red", async () => {
    const prov = crearProveedorMock();
    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: crearEthersMock(),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, rpcLectura: "https://rpc.example" }
    });

    const cuentas = [];
    const redes = [];
    api.escuchar("cuenta", (c) => cuentas.push(c));
    api.escuchar("red", (r) => redes.push(r));

    prov.emitir("accountsChanged", [VERIFICADOR]);
    prov.emitir("chainChanged", "0x1");

    assert.deepEqual(cuentas, [VERIFICADOR]);
    assert.deepEqual(redes, [1]);
});

test("AUD-01: obtenerHistorial combina eventos HitoFund y Token por intervalos, sin duplicados y ordenados", async () => {
    const prov = crearProveedorMock();
    const rangosConsultados = [];

    class HistInterface {
        parseLog(log) { return log._parsed ?? null; }
    }
    class HistProvider extends ProveedorContratosMock {
        async getBlockNumber() { return 12; }
        async getBlock(num) { return { timestamp: 1800000000 + Number(num) * 10 }; }
    }
    class HistContract extends ContratoValidacionMock {
        constructor(dir) { super(); this.dir = dir; }
        async queryFilter(filtro, desde, hasta) {
            rangosConsultados.push({ dir: this.dir, filtro, desde, hasta });
            if (this.dir === CONTRATO_DEMO && desde <= 5 && hasta >= 5) {
                const ev1 = {
                    fragment: { name: "ProyectoCreado" },
                    args: { id: 1n, ejecutor: EJECUTOR, verificador: VERIFICADOR, meta: 2400_000000n, categoria: 1n },
                    blockNumber: 5, transactionIndex: 1, index: 0, transactionHash: TX_HASH
                };
                return [ev1, ev1]; // duplicado intencional para verificar deduplicación
            }
            if (this.dir === TOKEN_DEMO && filtro === "Approval" && desde <= 6 && hasta >= 6) {
                return [{
                    fragment: { name: "Approval" },
                    args: { owner: EJECUTOR, spender: CONTRATO_DEMO, value: 1000_000000n },
                    blockNumber: 6, transactionIndex: 0, index: 0, transactionHash: "0x" + "11".repeat(32)
                }];
            }
            if (this.dir === TOKEN_DEMO && filtro === "FaucetUsado" && desde <= 5 && hasta >= 5) {
                return [{
                    fragment: { name: "FaucetUsado" },
                    args: { cuenta: EJECUTOR, monto: 5000_000000n },
                    blockNumber: 5, transactionIndex: 0, index: 0, transactionHash: "0x" + "22".repeat(32)
                }];
            }
            return [];
        }
    }

    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: HistProvider, JsonRpcProvider: HistProvider, Contract: HistContract, Interface: HistInterface }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 1, maxRangoBloques: 5, rpcLectura: "https://rpc.example" }
    });

    const historial = await api.obtenerHistorial();
    // Bloques 1..5, 6..10, 11..12 => 3 intervalos * 3 consultas = 9 consultas
    assert.equal(rangosConsultados.length, 9);
    // 3 eventos únicos (duplicado eliminado), ordenados: blk 5 tx0 (FaucetUsado), blk 5 tx1 (ProyectoCreado), blk 6 (Approval)
    assert.equal(historial.length, 3);
    assert.deepEqual(historial.map((e) => e.nombre), ["FaucetUsado", "ProyectoCreado", "Approval"]);
});

test("AUD-01: obtenerHistorial falla explícitamente ante error RPC sin devolver datos parciales", async () => {
    const prov = crearProveedorMock();
    class ErrProvider extends ProveedorContratosMock {
        async getBlockNumber() { return 10; }
    }
    class ErrContract extends ContratoValidacionMock {
        async queryFilter() { throw new Error("RPC block range exceeded"); }
    }
    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: ErrProvider, JsonRpcProvider: ErrProvider, Contract: ErrContract, Interface: class {} }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, maxRangoBloques: 5, rpcLectura: "https://rpc.example" }
    });
    await assert.rejects(() => api.obtenerHistorial(), /RPC block range exceeded/);
});

test("AUD-02 y AUD-03: validación de hitos, traducción de errores en obtenerRol y verificación de Signer", async () => {
    const prov = crearProveedorMock();
    let cuentaSigner = EJECUTOR;
    let cuentaSolicitada = null;

    class SecProvider extends ProveedorContratosMock {
        async getSigner(addr) {
            cuentaSolicitada = addr;
            return { getAddress: async () => cuentaSigner };
        }
    }
    class SecContract extends ContratoValidacionMock {
        async obtenerProyecto(id) {
            return {
                id, ejecutor: EJECUTOR, verificador: VERIFICADOR, titulo: "T", categoria: 0n,
                meta: 100n, recaudado: 0n, pagado: 0n, fechaLimiteAceptacion: 1800010000n,
                fechaLimiteFinanciacion: 1800020000n, plazoRevision: 86400n, metadatosURI: "https://x",
                metadatosHash: HASH_DEMO, estado: 0n, hitoActual: 0n, cantidadHitos: 1n,
                saldoReembolsable: 0n, totalReembolsado: 0n, creadoEn: 1800000000n
            };
        }
        async aportes() { throw Object.assign(new Error("revert"), { reason: "Proyecto inexistente" }); }
    }

    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: SecProvider, JsonRpcProvider: SecProvider, Contract: SecContract, Interface: class {} }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    });

    // hitos no-array -> FORMATO_INVALIDO
    await assert.rejects(
        () => api.crearProyecto({
            titulo: "T", categoria: "Social", verificador: VERIFICADOR, meta: 100n,
            fechaLimiteAceptacion: 1800010000, fechaLimiteFinanciacion: 1800020000, plazoRevision: 86400,
            metadatosURI: "https://x", metadatosHash: HASH_DEMO
        }, null),
        (e) => e.codigo === "FORMATO_INVALIDO"
    );

    // obtenerRol traduce error en aportes() -> PROYECTO_INEXISTENTE
    await assert.rejects(() => api.obtenerRol(1, VERIFICADOR.replace("3", "9")), (e) => e.codigo === "PROYECTO_INEXISTENTE");

    // Signer no coincide con la cuenta conectada -> BILLETERA_NO_CONECTADA
    cuentaSigner = VERIFICADOR;
    await assert.rejects(() => api.cancelar(1), (e) => e.codigo === "BILLETERA_NO_CONECTADA");
    assert.equal(cuentaSolicitada, EJECUTOR);
});

test("AUD-05 y roles adicionales: listarProyectos con concurrencia controlada y operaciones depositar/aprobarHito/rechazarHito", async () => {
    const prov = crearProveedorMock();
    let enVuelo = 0;
    let maxEnVuelo = 0;

    class RoleInterface {
        parseLog(log) { return log._parsed ?? null; }
    }
    class RoleProvider extends ProveedorContratosMock {
        async getSigner() { return { getAddress: async () => EJECUTOR }; }
        async getBlock() { return { timestamp: 1800000200 }; }
    }
    class RoleContract extends ContratoValidacionMock {
        async totalProyectos() { return 5n; }
        async obtenerProyecto(id) {
            enVuelo += 1;
            maxEnVuelo = Math.max(maxEnVuelo, enVuelo);
            await new Promise((r) => setTimeout(r, 5));
            enVuelo -= 1;
            return {
                id, ejecutor: EJECUTOR, verificador: VERIFICADOR, titulo: `P${id}`, categoria: 0n,
                meta: 1000_000000n, recaudado: 0n, pagado: 0n, fechaLimiteAceptacion: 1800010000n,
                fechaLimiteFinanciacion: 1800020000n, plazoRevision: 86400n, metadatosURI: "https://x",
                metadatosHash: HASH_DEMO, estado: 1n, hitoActual: 0n, cantidadHitos: 1n,
                saldoReembolsable: 0n, totalReembolsado: 0n, creadoEn: 1800000000n
            };
        }
        async approve() { return { hash: TX_HASH, wait: async () => ({ status: 1, blockNumber: 1, hash: TX_HASH, logs: [] }) }; }
        async depositar() {
            return {
                hash: TX_HASH,
                wait: async () => ({
                    status: 1, blockNumber: 2, hash: TX_HASH,
                    logs: [{ address: CONTRATO_DEMO, _parsed: { name: "AporteRealizado", args: { id: 1n, aportante: EJECUTOR, monto: 500_000000n, recaudado: 500_000000n } } }]
                })
            };
        }
        async aprobarHito() {
            return {
                hash: TX_HASH,
                wait: async () => ({
                    status: 1, blockNumber: 3, hash: TX_HASH,
                    logs: [{ address: CONTRATO_DEMO, _parsed: { name: "HitoAprobado", args: { id: 1n, indiceHito: 0n, monto: 500_000000n, ejecutor: EJECUTOR } } }]
                })
            };
        }
        async aceptarVerificador() { return { hash: TX_HASH, wait: async () => ({ status: 1, blockNumber: 4, hash: TX_HASH, logs: [] }) }; }
        async rechazarHito() { return { hash: TX_HASH, wait: async () => ({ status: 1, blockNumber: 5, hash: TX_HASH, logs: [] }) }; }
        async retirarReembolso() {
            return {
                hash: TX_HASH,
                wait: async () => ({
                    status: 1, blockNumber: 6, hash: TX_HASH,
                    logs: [{ address: CONTRATO_DEMO, _parsed: { name: "ReembolsoRetirado", args: { id: 1n, aportante: EJECUTOR, monto: 500_000000n } } }]
                })
            };
        }
    }

    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: RoleProvider, JsonRpcProvider: RoleProvider, Contract: RoleContract, Interface: RoleInterface }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, concurrenciaRpc: 2, rpcLectura: "https://rpc.example" }
    });

    const lista = await api.listarProyectos();
    assert.equal(lista.length, 5);
    assert.ok(maxEnVuelo <= 2, `Concurrencia excedida: ${maxEnVuelo}`);

    let enviado = null;
    await api.autorizarTokens(500_000000n, { alEnviar: (h) => { enviado = h; } });
    assert.equal(enviado, TX_HASH);

    const resDep = await api.depositar(1, 500_000000n);
    assert.equal(resDep.eventos[0].nombre, "AporteRealizado");

    const resAprob = await api.aprobarHito(1);
    assert.equal(resAprob.eventos[0].nombre, "HitoAprobado");

    await api.aceptarVerificador(1);
    await api.rechazarHito(1, "Motivo");
    const resReemb = await api.retirarReembolso(1);
    assert.equal(resReemb.monto, 500_000000n);
});

test("AUD-3-02: obtenerEstadoTransaccion en adaptador blockchain distingue pendiente, status 1, status 0, no encontrada, RPC y red", async () => {
    const prov = crearProveedorMock();
    let reciboSimulado = null;
    let txSimulada = null;
    let errorRpc = null;

    class TxInterface {
        parseLog(log) { return log._parsed ?? null; }
    }
    class TxProvider extends ProveedorContratosMock {
        async getTransactionReceipt() {
            if (errorRpc) throw errorRpc;
            return reciboSimulado;
        }
        async getTransaction() {
            if (errorRpc) throw errorRpc;
            return txSimulada;
        }
    }

    const api = crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: TxProvider, JsonRpcProvider: TxProvider, Contract: ContratoValidacionMock, Interface: TxInterface }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: CONTRATO_DEMO, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    });

    // Hash vacío o inválido
    await assert.rejects(() => api.obtenerEstadoTransaccion(""), (e) => e.codigo === "FORMATO_INVALIDO");
    await assert.rejects(() => api.obtenerEstadoTransaccion("0x123"), (e) => e.codigo === "FORMATO_INVALIDO");

    // Pendiente (sin recibo, tx presente)
    reciboSimulado = null;
    txSimulada = { hash: TX_HASH };
    const rPend = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rPend.estado, "pendiente");
    assert.equal(rPend.status, null);

    // No encontrada (sin recibo ni tx)
    txSimulada = null;
    const rDesc = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rDesc.estado, "desconocida");

    // Confirmada status === 1 con evento ProyectoCreado del contrato HitoFund
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 55,
        logs: [{ address: CONTRATO_DEMO, _parsed: { name: "ProyectoCreado", args: { id: 12n } } }]
    };
    const rOk = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rOk.estado, "confirmada");
    assert.equal(rOk.status, 1);
    assert.equal(rOk.idProyecto, 12);

    // Revertida status === 0
    reciboSimulado = { hash: TX_HASH, status: 0, blockNumber: 56, logs: [] };
    const rRev = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rRev.estado, "revertida");
    assert.equal(rRev.status, 0);

    // Error RPC
    errorRpc = new Error("RPC timeout");
    await assert.rejects(() => api.obtenerEstadoTransaccion(TX_HASH), /RPC timeout/);
    errorRpc = null;

    // Red incorrecta
    prov.chainId = "0x1";
    await assert.rejects(() => api.obtenerEstadoTransaccion(TX_HASH), (e) => e.codigo === "RED_INCORRECTA");
});

test("AUD-4-01 / AUD-4-02 / AUD-4-03: obtenerEstadoTransaccion valida emisor de evento, hash de recibo, logs malformados y status 1 sin evento", async () => {
    const prov = crearProveedorMock();
    const OTRO_CONTRATO = "0x9999999999999999999999999999999999999999";
    const OTRO_HASH = "0x" + "dd".repeat(32);
    let reciboSimulado = null;
    let contratoHitoFund = CONTRATO_DEMO;

    class TxInterface {
        parseLog(log) {
            if (log._debeFallar) throw new Error("Log corrupto");
            return log._parsed ?? null;
        }
    }
    class TxProvider extends ProveedorContratosMock {
        async getTransactionReceipt() { return reciboSimulado; }
        async getTransaction() { return null; }
    }

    const crearApi = () => crearAdaptadorBlockchain({
        obtenerProveedor: () => prov,
        ethers: async () => ({ BrowserProvider: TxProvider, JsonRpcProvider: TxProvider, Contract: ContratoValidacionMock, Interface: TxInterface }),
        almacenamiento: crearStorageMemoria(),
        contratos: { hitoFund: contratoHitoFund, token: TOKEN_DEMO, bloqueDespliegue: 0, rpcLectura: "https://rpc.example" }
    });

    const api = crearApi();

    // Prueba 1: Evento ProyectoCreado legítimo del contrato HitoFund configurado (insensible a mayúsculas)
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 100,
        logs: [{ address: CONTRATO_DEMO.toUpperCase().replace("0X", "0x"), _parsed: { name: "ProyectoCreado", args: { id: 42n } } }]
    };
    const rLegit = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rLegit.estado, "confirmada");
    assert.equal(rLegit.idProyecto, 42);

    // Prueba 2: Evento ProyectoCreado emitido por otro contrato se ignora
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 101,
        logs: [{ address: OTRO_CONTRATO, _parsed: { name: "ProyectoCreado", args: { id: 999n } } }]
    };
    const rAjeno = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rAjeno.estado, "confirmada_sin_evento");
    assert.equal(rAjeno.status, 1);
    assert.equal(rAjeno.idProyecto, null);

    // Prueba 3: Recibo status 1 sin evento ProyectoCreado
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 102,
        logs: [{ address: CONTRATO_DEMO, _parsed: { name: "OtraCosa", args: {} } }]
    };
    const rSinEvento = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rSinEvento.estado, "confirmada_sin_evento");
    assert.equal(rSinEvento.idProyecto, null);

    // Prueba 4: Recibo con hash distinto al consultado
    reciboSimulado = {
        hash: OTRO_HASH,
        status: 1,
        blockNumber: 103,
        logs: [{ address: CONTRATO_DEMO, _parsed: { name: "ProyectoCreado", args: { id: 5n } } }]
    };
    const rHashDistinto = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rHashDistinto.estado, "desconocida");
    assert.equal(rHashDistinto.inconsistenciaRecibo, true);
    assert.equal(rHashDistinto.idProyecto, null);

    // Prueba 5: Recibo sin hash o con hash malformado
    reciboSimulado = {
        status: 1,
        blockNumber: 104,
        logs: [{ address: CONTRATO_DEMO, _parsed: { name: "ProyectoCreado", args: { id: 6n } } }]
    };
    const rSinHash = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rSinHash.estado, "desconocida");
    assert.equal(rSinHash.inconsistenciaRecibo, true);
    assert.equal(rSinHash.idProyecto, null);

    reciboSimulado = { hash: "0x1234", status: 1, blockNumber: 104, logs: [] };
    const rHashMal = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rHashMal.estado, "desconocida");
    assert.equal(rHashMal.inconsistenciaRecibo, true);

    // Prueba 6: Log malformado o que lanza al decodificar se ignora sin romper la verificación
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 105,
        logs: [
            { address: CONTRATO_DEMO, _debeFallar: true },
            { address: "direccion-invalida", _parsed: { name: "ProyectoCreado", args: { id: 88n } } },
            { address: CONTRATO_DEMO, _parsed: { name: "ProyectoCreado", args: { id: 15n } } }
        ]
    };
    const rLogMix = await api.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rLogMix.estado, "confirmada");
    assert.equal(rLogMix.idProyecto, 15);

    // Prueba 7: Dirección de contrato HitoFund no configurada -> no extrae idProyecto
    contratoHitoFund = "";
    const apiSinDir = crearApi();
    reciboSimulado = {
        hash: TX_HASH,
        status: 1,
        blockNumber: 106,
        logs: [{ address: CONTRATO_DEMO, _parsed: { name: "ProyectoCreado", args: { id: 20n } } }]
    };
    const rSinDir = await apiSinDir.obtenerEstadoTransaccion(TX_HASH);
    assert.equal(rSinDir.estado, "confirmada_sin_evento");
    assert.equal(rSinDir.idProyecto, null);
});

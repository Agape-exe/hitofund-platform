import test from "node:test";
import assert from "node:assert/strict";
import {
    MAX_TAMANO_EVIDENCIA_BYTES,
    validarTamanoArchivo,
    calcularHash,
    calcularHashDetallado,
    construirMetadatosProyecto,
    generarMetadatosYHash
} from "../../frontend/shared/evidence/hash.js";
import { parsearMontoToken, formatearMontoToken, sumarMontos } from "../../frontend/shared/evidence/money.js";
import { esHashBytes32Valido } from "../../frontend/shared/evidence/validation.js";
import { escapeHtml } from "../../frontend/shared/evidence/html.js";

test("Mismo archivo produce hash SHA-256 idéntico en formato bytes32 (0x + 64 hex)", async () => {
    const contenido = new TextEncoder().encode("Evidencia técnica de prueba HitoFund");
    const archivo1 = new Blob([contenido], { type: "text/plain" });
    const archivo2 = new Blob([contenido], { type: "text/plain" });

    const hash1 = await calcularHash(archivo1);
    const hash2 = await calcularHash(archivo2);

    assert.equal(hash1, hash2);
    assert.match(hash1, /^0x[0-9a-f]{64}$/);
    assert.equal(hash1.length, 66);
    assert.equal(esHashBytes32Valido(hash1), true);
});

test("Archivo modificado (1 byte distinto) produce hash SHA-256 diferente", async () => {
    const a = new Blob(["Contenido original v1"], { type: "text/plain" });
    const b = new Blob(["Contenido original v2"], { type: "text/plain" });

    const hashA = await calcularHash(a);
    const hashB = await calcularHash(b);

    assert.notEqual(hashA, hashB);
});

test("Archivo vacío (0 bytes) se gestiona correctamente y devuelve hash SHA-256 estándar", async () => {
    const vacio = new Blob([], { type: "application/octet-stream" });
    const res = await calcularHashDetallado(vacio);

    assert.equal(res.vacio, true);
    assert.equal(res.tamanoBytes, 0);
    assert.equal(res.hash, "0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

test("Entrada nula lanza error descriptivo en calcularHash", async () => {
    await assert.rejects(() => calcularHash(null), /No se proporcionó ningún archivo/);
});

test("Integridad de metadatos JSON: bytes exactos UTF-8 generan hash reproducible", async () => {
    const meta = construirMetadatosProyecto({
        titulo: "Robot velocista",
        descripcion: "Proyecto universitario",
        categoria: 1,
        categoriaLabel: "Universitario",
        ejecutorNombre: "Equipo Demo",
        ejecutorOrganizacion: "Universidad Demo",
        ejecutorDireccion: "0x1111111111111111111111111111111111111111",
        verificadorDireccion: "0x3333333333333333333333333333333333333333",
        metaTokens: "2400",
        metaUnidadesMinimas: "2400000000",
        fechaLimiteAceptacion: 1900000000,
        fechaLimiteFinanciacion: 1900500000,
        plazoRevisionSegundos: 432000,
        hitos: [
            {
                entregable: "Planos y diseño CAD",
                montoTokens: "800",
                montoUnidadesMinimas: "800000000",
                fechaLimite: 1901000000,
                criterioAceptacion: "Planos completos"
            }
        ],
        generadoEn: "2026-12-16T00:00:00.000Z"
    });

    const { jsonExacto, hash, tamanoBytes } = await generarMetadatosYHash(meta);
    assert.ok(tamanoBytes > 0);
    assert.match(hash, /^0x[0-9a-f]{64}$/);

    // Recalcular desde los bytes UTF-8 del JSON exacto debe dar el mismo hash
    const rehash = await calcularHash(new TextEncoder().encode(jsonExacto));
    assert.equal(rehash, hash);
});

test("Aritmética monetaria exacta sin flotantes (6 decimales) y gramática estricta de comas (Obs 1)", () => {
    const m1 = parsearMontoToken("2400");
    const m2 = parsearMontoToken("2,400");
    const m3 = parsearMontoToken("1,250,000.50");
    const m4 = parsearMontoToken("0.000001");
    assert.equal(m1, 2400_000000n);
    assert.equal(m2, 2400_000000n);
    assert.equal(m3, 1_250_000_500000n);
    assert.equal(m4, 1n);
    assert.equal(sumarMontos([m1, parsearMontoToken("1000.50"), parsearMontoToken("599.50")]), 4000_000000n);
    assert.equal(formatearMontoToken(2400_000000n), "2,400 htPEN");

    for (const invalido of ["1,5", "2,40,0", "1,,000", "abc", "-10", "1.1234567", ""]) {
        assert.throws(() => parsearMontoToken(invalido), /inválid|obligatorio|decimales|Agrupación/i, `Debió rechazar: ${invalido}`);
    }
    assert.throws(() => parsearMontoToken(12.34), /texto o BigInt/i);
});

test("Límite de tamaño de archivo antes de cargar en memoria (Obs 6B)", async () => {
    const grandeSimulado = {
        size: MAX_TAMANO_EVIDENCIA_BYTES + 1,
        arrayBuffer: async () => { throw new Error("No debió leerse en memoria"); }
    };
    const check = validarTamanoArchivo(grandeSimulado);
    assert.equal(check.valido, false);
    assert.match(check.motivo, /límite máximo/i);
    await assert.rejects(() => calcularHash(grandeSimulado), /límite máximo/i);
});

test("Escape HTML centralizado cubre &, <, >, comillas dobles y simples (Obs 10)", () => {
    const entrada = `<script>alert('xss' & "test")</script>`;
    const salida = escapeHtml(entrada);
    assert.equal(salida, "&lt;script&gt;alert(&#39;xss&#39; &amp; &quot;test&quot;)&lt;/script&gt;");
});

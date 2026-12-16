import test from "node:test";
import assert from "node:assert/strict";
import {
    calcularHash,
    calcularHashDetallado,
    construirMetadatosProyecto,
    generarMetadatosYHash
} from "../../frontend/shared/evidence/hash.js";
import { parsearMontoToken, formatearMontoToken, sumarMontos } from "../../frontend/shared/evidence/money.js";
import { esHashBytes32Valido } from "../../frontend/shared/evidence/validation.js";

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

test("Aritmética monetaria exacta sin flotantes (6 decimales)", () => {
    const m1 = parsearMontoToken("800");
    const m2 = parsearMontoToken("1000.50");
    const m3 = parsearMontoToken("599.50");
    assert.equal(sumarMontos([m1, m2, m3]), 2400_000000n);
    assert.equal(formatearMontoToken(2400_000000n), "2,400 htPEN");
    assert.throws(() => parsearMontoToken("-10"), /inválido|negativo/i);
    assert.throws(() => parsearMontoToken("1.1234567"), /más de 6 decimales/);
});

// Enlace del JSON de metadatos al publicar un proyecto (GitHub Gist).
//     node --test tests/executor/enlace-metadatos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { validarEnlaceMetadatos } from "../../frontend/shared/evidence/validation.js";

const RAW = "https://gist.githubusercontent.com/usuario/0123abc/raw/4567def/hitofund-metadata.json";

test("La URL Raw de un Gist se acepta sin advertencias", () => {
    const r = validarEnlaceMetadatos(`  ${RAW}  `);
    assert.equal(r.valido, true);
    assert.equal(r.esGistRaw, true);
    assert.equal(r.advertencia, null);
});

test("La página del Gist se acepta con un aviso que pide la URL Raw", () => {
    const r = validarEnlaceMetadatos("https://gist.github.com/usuario/0123abc");
    assert.equal(r.valido, true);
    assert.equal(r.esGistRaw, false);
    assert.match(r.advertencia, /Raw/);
});

test("Google Drive avisa de que el verificador no podrá leer los criterios", () => {
    const r = validarEnlaceMetadatos("https://drive.google.com/file/d/1/view");
    assert.equal(r.valido, true);
    assert.match(r.advertencia, /no podrá leer los criterios/);
});

test("Un dominio que solo se parece al de Gist no pasa por bueno", () => {
    const r = validarEnlaceMetadatos("https://gist.githubusercontent.com.ejemplo.com/a.json");
    assert.equal(r.esGistRaw, false);
    assert.ok(r.advertencia);
});

test("Se rechazan el enlace vacío, sin HTTPS, con credenciales o mal formado", () => {
    for (const enlace of ["", "   ", RAW.replace("https:", "http:"), "https://u:p@gist.githubusercontent.com/a", "no es una url"]) {
        const r = validarEnlaceMetadatos(enlace);
        assert.equal(r.valido, false, enlace);
        assert.ok(r.motivo, enlace);
    }
});

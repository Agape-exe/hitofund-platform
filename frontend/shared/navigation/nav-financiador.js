/**
 * Menú y cabecera de las pantallas públicas y del financiador (Módulo 03).
 *
 * Reutiliza la cabecera común (header.js: billetera, cuenta, red y saldo) y solo le pasa
 * su propio menú. Cada página dice su carpeta con `raiz` para que los enlaces funcionen:
 *   - frontend/index.html           → raiz "./"
 *   - frontend/catalog/*.html       → raiz "../"  (valor por defecto)
 *   - frontend/funder/*.html        → raiz "../"
 */

import { renderizarHeader } from "./header.js";

/**
 * @param {{
 *   activa: 'inicio'|'catalogo'|'aportes'|'ejecutor'|'verificador',
 *   raiz?: string,
 *   onCambioCuenta?: () => void
 * }} opciones
 */
export function montarCabecera({ activa, raiz = "../", onCambioCuenta }) {
    const contenedor = document.getElementById("hf-header-root");
    if (!contenedor) throw new Error('Falta <div id="hf-header-root"></div> en la página.');

    const nav = [
        { clave: "inicio", texto: "Inicio", href: `${raiz}index.html` },
        { clave: "catalogo", texto: "Catálogo", href: `${raiz}catalog/index.html` },
        { clave: "aportes", texto: "Mis aportes", href: `${raiz}funder/index.html` },
        { clave: "ejecutor", texto: "Ejecutor", href: `${raiz}executor/index.html` },
        { clave: "verificador", texto: "Verificador", href: `${raiz}verifier/index.html` }
    ];

    return renderizarHeader(contenedor, {
        paginaActiva: activa,
        onCambioCuenta,
        marca: { texto: "HitoFund", href: `${raiz}index.html` },
        nav
    });
}

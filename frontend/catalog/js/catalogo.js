/**
 * Catálogo público (frontend/catalog/index.html).
 * Lista los proyectos ya aceptados, con filtros por categoría, estado y título.
 * Es solo lectura: no pide billetera.
 */

import { api, CATEGORIAS } from "../../shared/api/index.js";
import { montarCabecera } from "../../shared/navigation/nav-financiador.js";
import {
    ESTADOS_CATALOGO,
    ETIQUETAS_CATEGORIA,
    ETIQUETAS_ESTADO_PROYECTO,
    esVisibleEnCatalogo,
    escapeHtml,
    mensajeError,
    tarjetaProyecto
} from "./comun.js";

const selCategoria = document.getElementById("filtro-categoria");
const selEstado = document.getElementById("filtro-estado");
const inpBusqueda = document.getElementById("filtro-busqueda");
const lista = document.getElementById("catalogo-lista");
const conteo = document.getElementById("catalogo-conteo");
const alerta = document.getElementById("catalogo-alerta");

/** Todos los proyectos visibles (se filtran en memoria al cambiar los filtros). */
let proyectos = [];

function llenarFiltros() {
    selCategoria.innerHTML = `<option value="">Todas las categorías</option>` +
        CATEGORIAS.map((c) => `<option value="${c}">${escapeHtml(ETIQUETAS_CATEGORIA[c])}</option>`).join("");
    selEstado.innerHTML = `<option value="">Todos los estados</option>` +
        ESTADOS_CATALOGO.map((e) => `<option value="${e}">${escapeHtml(ETIQUETAS_ESTADO_PROYECTO[e])}</option>`).join("");
}

function filtrar() {
    const categoria = selCategoria.value;
    const estado = selEstado.value;
    const texto = inpBusqueda.value.trim().toLowerCase();
    return proyectos.filter((p) =>
        (!categoria || p.categoria === categoria) &&
        (!estado || p.estado === estado) &&
        (!texto || p.titulo.toLowerCase().includes(texto)));
}

function dibujar() {
    const visibles = filtrar();
    conteo.textContent = `${visibles.length} de ${proyectos.length} proyectos`;

    if (visibles.length === 0) {
        lista.innerHTML = `
            <article class="hf-card" style="grid-column: 1 / -1; text-align: center; padding: 2.25rem;">
                <h2 style="margin-top: 0;">No hay proyectos para mostrar</h2>
                <p class="hf-muted" style="margin-bottom: 0;">
                    ${proyectos.length === 0
                        ? "Todavía no hay proyectos publicados."
                        : "Ningún proyecto coincide con los filtros. Prueba con otros."}
                </p>
            </article>`;
        return;
    }

    // Los que están abiertos a financiación primero: son los que el visitante puede apoyar.
    const orden = [...visibles].sort((a, b) =>
        Number(b.estado === "Financiando") - Number(a.estado === "Financiando") || b.id - a.id);
    lista.innerHTML = orden
        .map((p) => tarjetaProyecto(p, { href: `./project-detail.html?id=${p.id}` }))
        .join("");
}

async function cargar() {
    try {
        proyectos = (await api.listarProyectos()).filter(esVisibleEnCatalogo);
        alerta.hidden = true;
    } catch (error) {
        proyectos = [];
        alerta.hidden = false;
        alerta.textContent = `No se pudo leer el catálogo: ${mensajeError(error)}`;
    }
    dibujar();
}

selCategoria.addEventListener("change", dibujar);
selEstado.addEventListener("change", dibujar);
inpBusqueda.addEventListener("input", dibujar);
document.getElementById("btn-limpiar").addEventListener("click", () => {
    selCategoria.value = "";
    selEstado.value = "";
    inpBusqueda.value = "";
    dibujar();
});

llenarFiltros();
await montarCabecera({ activa: "catalogo" });
await cargar();
api.escuchar("datos", cargar);

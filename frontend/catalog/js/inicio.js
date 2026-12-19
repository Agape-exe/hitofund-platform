/**
 * Portada de HitoFund (frontend/index.html): cifras generales de la plataforma.
 * Solo lee datos; funciona sin billetera conectada.
 */

import { api } from "../../shared/api/index.js";
import { sumarMontos } from "../../shared/evidence/money.js";
import { montarCabecera } from "../../shared/navigation/nav-financiador.js";
import { esVisibleEnCatalogo, formatearMontoToken, mensajeError } from "./comun.js";

async function cargarCifras() {
    const alerta = document.getElementById("inicio-alerta");
    try {
        const proyectos = (await api.listarProyectos()).filter(esVisibleEnCatalogo);
        alerta.hidden = true;
        document.getElementById("kpi-publicados").textContent = String(proyectos.length);
        document.getElementById("kpi-financiando").textContent =
            String(proyectos.filter((p) => p.estado === "Financiando").length);
        document.getElementById("kpi-recaudado").textContent =
            formatearMontoToken(sumarMontos(proyectos.map((p) => p.recaudado)));
        document.getElementById("kpi-pagado").textContent =
            formatearMontoToken(sumarMontos(proyectos.map((p) => p.pagado)));
    } catch (error) {
        // Por ejemplo, el modo blockchain sin contratos desplegados todavía.
        alerta.hidden = false;
        alerta.textContent = `No se pudieron leer los proyectos: ${mensajeError(error)}`;
    }
}

// La cabecera avisa (onCambioCuenta) cuando cambia la cuenta, la red o los datos.
await montarCabecera({ activa: "inicio", raiz: "./", onCambioCuenta: cargarCifras });
await cargarCifras();

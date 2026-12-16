/**
 * Adaptador Mock local de HitoFund compatible con las firmas de `HitoFund.sol`
 * y la interfaz común de frontend.
 *
 * - Almacena montos como cadenas de unidades mínimas (6 decimales, nunca float).
 * - Persiste en `localStorage` cuando está en navegador; usa memoria en Node.js.
 * - Incluye proyectos ficticios para probar todos los estados del Módulo 04.
 */

import {
    CATEGORIAS,
    ESTADOS_PROYECTO,
    ESTADOS_HITO,
    CUENTAS_PRUEBA_MOCK,
    ETHERSCAN_SEPOLIA_BASE
} from "../api/constants.js";
import {
    esDireccionEthereumValida,
    esHashBytes32Valido,
    HASH_CERO
} from "../evidence/validation.js";

const STORAGE_KEY = "hitofund_mock_state_v1";

function generarTxHashSimulado(semilla) {
    const base = Array.from(String(semilla))
        .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("");
    const rand = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
    return "0x" + (base + rand).padEnd(64, "a").slice(0, 64);
}

function crearEstadoInicial() {
    const ahora = Math.floor(Date.now() / 1000);
    const dia = 86400;

    const ejecutorA = CUENTAS_PRUEBA_MOCK[0].direccion;
    const ejecutorB = CUENTAS_PRUEBA_MOCK[1].direccion;
    const verificador = CUENTAS_PRUEBA_MOCK[2].direccion;

    const proyectos = [
        {
            id: 1,
            ejecutor: ejecutorA,
            verificador,
            titulo: "Robot velocista autónomo",
            descripcion: "Diseño, fabricación y pruebas de un robot velocista seguidor de línea de alta velocidad para competencia universitaria.",
            categoria: CATEGORIAS.Universitario,
            ejecutorNombre: "Club de Mecatrónica Demo",
            ejecutorOrganizacion: "Facultad de Ingeniería Demo",
            meta: "2400000000", // 2,400 htPEN
            recaudado: "2400000000",
            pagado: "800000000", // 800 htPEN (Hito 1 aprobado)
            fechaLimiteAceptacion: ahora - 15 * dia,
            fechaLimiteFinanciacion: ahora - 7 * dia,
            plazoRevision: 5 * dia,
            metadatosURI: "https://drive.google.com/file/d/mock-metadata-robot-velocista/view",
            metadatosHash: "0x" + "1a2b3c4d".repeat(8),
            estado: ESTADOS_PROYECTO.EnEjecucion,
            hitoActual: 1,
            cantidadHitos: 3,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora - 20 * dia,
            hitos: [
                {
                    entregable: "Planos y diseño CAD",
                    criterioAceptacion: "Archivos CAD 3D completos, lista de materiales y diagrama eléctrico validados.",
                    monto: "800000000",
                    fechaLimite: ahora - 3 * dia,
                    estado: ESTADOS_HITO.Aprobado,
                    evidenciaURI: "https://drive.google.com/file/d/mock-hito1-cad/view",
                    evidenciaHash: "0x" + "ab12cd34".repeat(8),
                    fechaEnvio: ahora - 5 * dia,
                    motivoRechazo: "",
                    intentos: 1
                },
                {
                    entregable: "Construcción del prototipo",
                    criterioAceptacion: "Video de encendido, calibración de sensores IR y prueba de tracción en pista básica.",
                    monto: "1000000000",
                    fechaLimite: ahora + 7 * dia,
                    estado: ESTADOS_HITO.Rechazado,
                    evidenciaURI: "https://drive.google.com/file/d/mock-hito2-v1/view",
                    evidenciaHash: "0x" + "ef567890".repeat(8),
                    fechaEnvio: ahora - 1 * dia,
                    motivoRechazo: "El video adjunto no muestra la lectura estable de los sensores infrarrojos en curva cerrada.",
                    intentos: 1
                },
                {
                    entregable: "Pruebas y entrega final",
                    criterioAceptacion: "Cronometraje oficial en circuito completo (< 12 s) e informe técnico final.",
                    monto: "600000000",
                    fechaLimite: ahora + 20 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                }
            ],
            transacciones: [
                {
                    tipo: "ProyectoCreado",
                    fecha: ahora - 20 * dia,
                    hash: generarTxHashSimulado("p1-creado"),
                    detalle: "Proyecto publicado en estado Esperando verificador"
                },
                {
                    tipo: "EncargoAceptado",
                    fecha: ahora - 18 * dia,
                    hash: generarTxHashSimulado("p1-aceptado"),
                    detalle: "Verificador designado aceptó el encargo"
                },
                {
                    tipo: "FinanciacionCompletada",
                    fecha: ahora - 10 * dia,
                    hash: generarTxHashSimulado("p1-financiado"),
                    detalle: "Meta alcanzada (2,400 htPEN)"
                },
                {
                    tipo: "HitoAprobado",
                    fecha: ahora - 4 * dia,
                    hash: generarTxHashSimulado("p1-hito1-ok"),
                    detalle: "Hito 1 aprobado — Pago liberado: 800 htPEN"
                },
                {
                    tipo: "HitoRechazado",
                    fecha: ahora - 1 * dia,
                    hash: generarTxHashSimulado("p1-hito2-rej"),
                    detalle: "Hito 2 rechazado: sensor IR inestable en curva cerrada"
                }
            ]
        },
        {
            id: 2,
            ejecutor: ejecutorA,
            verificador,
            titulo: "Red de sensores IoT agrícolas",
            descripcion: "Despliegue de nodos inalámbricos LoRaWAN para monitoreo de humedad de suelo en parcelas experimentales.",
            categoria: CATEGORIAS.Empresarial,
            ejecutorNombre: "AgroTech Demo Lab",
            ejecutorOrganizacion: "Centro de Innovación Demo",
            meta: "9000000000", // 9,000 htPEN
            recaudado: "9000000000",
            pagado: "0",
            fechaLimiteAceptacion: ahora - 12 * dia,
            fechaLimiteFinanciacion: ahora - 5 * dia,
            plazoRevision: 4 * dia,
            metadatosURI: "https://drive.google.com/file/d/mock-metadata-iot/view",
            metadatosHash: "0x" + "22334455".repeat(8),
            estado: ESTADOS_PROYECTO.EnEjecucion,
            hitoActual: 0,
            cantidadHitos: 3,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora - 16 * dia,
            hitos: [
                {
                    entregable: "Arquitectura y prototipo de nodo sensor",
                    criterioAceptacion: "Esquemático PCB, firmware v1.0 y reporte de consumo energético en reposo.",
                    monto: "3000000000",
                    fechaLimite: ahora + 10 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                },
                {
                    entregable: "Despliegue en campo y gateway",
                    criterioAceptacion: "Instalación de 5 nodos activos transmitiendo telemetría continua durante 7 días.",
                    monto: "4000000000",
                    fechaLimite: ahora + 25 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                },
                {
                    entregable: "Validación de alertas y entrega",
                    criterioAceptacion: "Manual de operación, código fuente documentado y acta de pruebas.",
                    monto: "2000000000",
                    fechaLimite: ahora + 40 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                }
            ],
            transacciones: [
                {
                    tipo: "ProyectoCreado",
                    fecha: ahora - 16 * dia,
                    hash: generarTxHashSimulado("p2-creado"),
                    detalle: "Proyecto publicado (9,000 htPEN)"
                },
                {
                    tipo: "FinanciacionCompletada",
                    fecha: ahora - 6 * dia,
                    hash: generarTxHashSimulado("p2-financiado"),
                    detalle: "Meta alcanzada — Proyecto En ejecución"
                }
            ]
        },
        {
            id: 3,
            ejecutor: ejecutorA,
            verificador,
            titulo: "Plataforma de reciclaje comunitario",
            descripcion: "Puntos de acopio vecinales con registro de pesaje y trazabilidad de materiales recuperados.",
            categoria: CATEGORIAS.Social,
            ejecutorNombre: "Colectivo Verde Demo",
            ejecutorOrganizacion: "Red Vecinal Demo",
            meta: "1500000000", // 1,500 htPEN
            recaudado: "0",
            pagado: "0",
            fechaLimiteAceptacion: ahora + 5 * dia,
            fechaLimiteFinanciacion: ahora + 20 * dia,
            plazoRevision: 3 * dia,
            metadatosURI: "https://drive.google.com/file/d/mock-metadata-reciclaje/view",
            metadatosHash: "0x" + "66778899".repeat(8),
            estado: ESTADOS_PROYECTO.EsperandoVerificador,
            hitoActual: 0,
            cantidadHitos: 2,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora - 1 * dia,
            hitos: [
                {
                    entregable: "Instalación de 2 puntos piloto",
                    criterioAceptacion: "Fotografías georreferenciadas y convenio de uso con junta vecinal.",
                    monto: "900000000",
                    fechaLimite: ahora + 30 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                },
                {
                    entregable: "Reporte de primera tonelada recuperada",
                    criterioAceptacion: "Boletas de pesaje acumuladas y memoria de impacto.",
                    monto: "600000000",
                    fechaLimite: ahora + 50 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                }
            ],
            transacciones: [
                {
                    tipo: "ProyectoCreado",
                    fecha: ahora - 1 * dia,
                    hash: generarTxHashSimulado("p3-creado"),
                    detalle: "Esperando aceptación del verificador"
                }
            ]
        },
        {
            id: 4,
            ejecutor: ejecutorA,
            verificador,
            titulo: "Kit educativo de energía solar",
            descripcion: "Módulos portátiles de energía fotovoltaica para talleres escolares rurales.",
            categoria: CATEGORIAS.Independiente,
            ejecutorNombre: "Taller Solar Demo",
            ejecutorOrganizacion: "Iniciativa Independiente Demo",
            meta: "1200000000",
            recaudado: "1200000000",
            pagado: "1200000000",
            fechaLimiteAceptacion: ahora - 40 * dia,
            fechaLimiteFinanciacion: ahora - 30 * dia,
            plazoRevision: 3 * dia,
            metadatosURI: "https://drive.google.com/file/d/mock-metadata-solar/view",
            metadatosHash: "0x" + "99aabbcc".repeat(8),
            estado: ESTADOS_PROYECTO.Completado,
            hitoActual: 1,
            cantidadHitos: 1,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora - 45 * dia,
            hitos: [
                {
                    entregable: "Entrega de 10 kits ensamblados y guía didáctica",
                    criterioAceptacion: "Acta de entrega y pruebas de carga verificadas.",
                    monto: "1200000000",
                    fechaLimite: ahora - 10 * dia,
                    estado: ESTADOS_HITO.Aprobado,
                    evidenciaURI: "https://drive.google.com/file/d/mock-hito-solar/view",
                    evidenciaHash: "0x" + "ddeeff00".repeat(8),
                    fechaEnvio: ahora - 12 * dia,
                    motivoRechazo: "",
                    intentos: 1
                }
            ],
            transacciones: [
                {
                    tipo: "ProyectoCompletado",
                    fecha: ahora - 11 * dia,
                    hash: generarTxHashSimulado("p4-done"),
                    detalle: "Proyecto completado — Total pagado: 1,200 htPEN"
                }
            ]
        },
        {
            id: 5,
            ejecutor: ejecutorB,
            verificador,
            titulo: "Sistema de telemetría hídrica (Otro Ejecutor)",
            descripcion: "Proyecto perteneciente a Ejecutor B para validar aislamiento de permisos por billetera.",
            categoria: CATEGORIAS.Empresarial,
            ejecutorNombre: "Laboratorio Robótica Demo",
            ejecutorOrganizacion: "Universidad Demo",
            meta: "3000000000",
            recaudado: "1800000000",
            pagado: "0",
            fechaLimiteAceptacion: ahora - 5 * dia,
            fechaLimiteFinanciacion: ahora + 12 * dia,
            plazoRevision: 3 * dia,
            metadatosURI: "https://drive.google.com/file/d/mock-metadata-hidrica/view",
            metadatosHash: "0x" + "44556677".repeat(8),
            estado: ESTADOS_PROYECTO.Financiando,
            hitoActual: 0,
            cantidadHitos: 2,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora - 8 * dia,
            hitos: [
                {
                    entregable: "Prototipo de caudalímetro",
                    criterioAceptacion: "Calibración con margen de error menor a 2%.",
                    monto: "1500000000",
                    fechaLimite: ahora + 25 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                },
                {
                    entregable: "Tablero de monitoreo",
                    criterioAceptacion: "Registro histórico exportable.",
                    monto: "1500000000",
                    fechaLimite: ahora + 40 * dia,
                    estado: ESTADOS_HITO.Pendiente,
                    evidenciaURI: "",
                    evidenciaHash: HASH_CERO,
                    fechaEnvio: 0,
                    motivoRechazo: "",
                    intentos: 0
                }
            ],
            transacciones: [
                {
                    tipo: "ProyectoCreado",
                    fecha: ahora - 8 * dia,
                    hash: generarTxHashSimulado("p5-creado"),
                    detalle: "Proyecto de Ejecutor B en financiación"
                }
            ]
        }
    ];

    return {
        cuentaActiva: ejecutorA,
        saldos: Object.fromEntries(CUENTAS_PRUEBA_MOCK.map((c) => [c.direccion.toLowerCase(), c.saldoUnidades])),
        ultimoId: proyectos.length,
        simularRechazoTx: false,
        latenciaMs: 350,
        proyectos
    };
}

export class MockHitoFundAdapter {
    constructor(opciones = {}) {
        this.usarStorage = opciones.usarStorage !== false && typeof localStorage !== "undefined";
        this.state = this._cargarEstado();
    }

    _cargarEstado() {
        if (this.usarStorage) {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    return JSON.parse(raw);
                }
            } catch {
                // fallback a estado inicial
            }
        }
        const inicial = crearEstadoInicial();
        this._guardarEstado(inicial);
        return inicial;
    }

    _guardarEstado(estado = this.state) {
        if (this.usarStorage) {
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
            } catch {
                // ignorar cuota excedida
            }
        }
    }

    reiniciarDemo() {
        this.state = crearEstadoInicial();
        this._guardarEstado();
        return this.state;
    }

    configurarSimulacion({ simularRechazoTx, latenciaMs } = {}) {
        if (typeof simularRechazoTx === "boolean") {
            this.state.simularRechazoTx = simularRechazoTx;
        }
        if (typeof latenciaMs === "number" && latenciaMs >= 0) {
            this.state.latenciaMs = latenciaMs;
        }
        this._guardarEstado();
    }

    async _esperarConfirmacion() {
        if (this.state.latenciaMs > 0) {
            await new Promise((r) => setTimeout(r, this.state.latenciaMs));
        }
        if (this.state.simularRechazoTx) {
            throw new Error("Transacción rechazada por el usuario en la billetera (simulación).");
        }
    }

    async conectarBilletera(direccionOpcional) {
        if (direccionOpcional) {
            if (!esDireccionEthereumValida(direccionOpcional)) {
                throw new Error("Dirección Ethereum inválida.");
            }
            this.state.cuentaActiva = direccionOpcional;
        } else if (!this.state.cuentaActiva) {
            this.state.cuentaActiva = CUENTAS_PRUEBA_MOCK[0].direccion;
        }
        this._guardarEstado();
        return this.state.cuentaActiva;
    }

    async desconectarBilletera() {
        this.state.cuentaActiva = null;
        this._guardarEstado();
    }

    obtenerCuentaActiva() {
        return this.state.cuentaActiva;
    }

    async obtenerSaldo(cuenta = this.state.cuentaActiva) {
        if (!cuenta) return "0";
        return this.state.saldos[cuenta.toLowerCase()] || "0";
    }

    async obtenerRol(id, cuenta = this.state.cuentaActiva) {
        const p = this.state.proyectos.find((item) => item.id === Number(id));
        if (!p || !cuenta) return "Visitante";
        const c = cuenta.toLowerCase();
        if (p.ejecutor.toLowerCase() === c) return "Ejecutor";
        if (p.verificador.toLowerCase() === c) return "Verificador";
        return "Financiador / Visitante";
    }

    async obtenerProyectos() {
        return this.state.proyectos.map((p) => ({ ...p, hitos: p.hitos.map((h) => ({ ...h })) }));
    }

    async obtenerProyecto(id) {
        const p = this.state.proyectos.find((item) => item.id === Number(id));
        if (!p) throw new Error("Proyecto inexistente.");
        return { ...p, hitos: p.hitos.map((h) => ({ ...h })) };
    }

    async obtenerHitos(id) {
        const p = await this.obtenerProyecto(id);
        return p.hitos;
    }

    /**
     * Crea un proyecto respetando las validaciones exactas de `HitoFund.crearProyecto()`.
     */
    async crearProyecto(datos) {
        const cuenta = this.state.cuentaActiva;
        if (!esDireccionEthereumValida(cuenta)) {
            throw new Error("Conecta una billetera antes de publicar el proyecto.");
        }

        const ahora = Math.floor(Date.now() / 1000);
        if (!datos.titulo || !String(datos.titulo).trim()) {
            throw new Error("Titulo vacio");
        }
        if (!esDireccionEthereumValida(datos.verificador)) {
            throw new Error("Verificador invalido");
        }
        if (datos.verificador.toLowerCase() === cuenta.toLowerCase()) {
            throw new Error("El verificador no puede ser el ejecutor");
        }
        if (Number(datos.fechaLimiteAceptacion) <= ahora) {
            throw new Error("La aceptacion debe vencer en el futuro");
        }
        if (Number(datos.fechaLimiteFinanciacion) <= Number(datos.fechaLimiteAceptacion)) {
            throw new Error("Financiacion debe vencer despues de la aceptacion");
        }
        if (Number(datos.plazoRevision) <= 0) {
            throw new Error("Plazo de revision invalido");
        }
        if (!datos.metadatosURI || !String(datos.metadatosURI).trim()) {
            throw new Error("Enlace de metadatos vacio");
        }
        if (!esHashBytes32Valido(datos.metadatosHash)) {
            throw new Error("Hash de metadatos vacio o invalido");
        }

        const hitosEntrada = datos.hitos || [];
        if (hitosEntrada.length < 1 || hitosEntrada.length > 10) {
            throw new Error("Debe tener entre 1 y 10 hitos");
        }

        let suma = 0n;
        let fechaAnterior = Number(datos.fechaLimiteFinanciacion);
        const hitosGuardados = hitosEntrada.map((h) => {
            const monto = BigInt(h.monto);
            if (monto <= 0n) throw new Error("Monto de hito debe ser positivo");
            if (!h.entregable || !String(h.entregable).trim()) throw new Error("Entregable vacio");
            if (Number(h.fechaLimite) <= fechaAnterior) throw new Error("Fechas de hitos fuera de orden");
            suma += monto;
            fechaAnterior = Number(h.fechaLimite);
            return {
                entregable: String(h.entregable).trim(),
                criterioAceptacion: String(h.criterioAceptacion || "").trim(),
                monto: monto.toString(),
                fechaLimite: Number(h.fechaLimite),
                estado: ESTADOS_HITO.Pendiente,
                evidenciaURI: "",
                evidenciaHash: HASH_CERO,
                fechaEnvio: 0,
                motivoRechazo: "",
                intentos: 0
            };
        });

        const metaBig = BigInt(datos.meta);
        if (suma !== metaBig) {
            throw new Error("La suma de los hitos debe ser igual a la meta");
        }

        await this._esperarConfirmacion();

        const nuevoId = ++this.state.ultimoId;
        const txHash = generarTxHashSimulado(`crear-${nuevoId}-${ahora}`);
        const nuevoProyecto = {
            id: nuevoId,
            ejecutor: cuenta,
            verificador: datos.verificador,
            titulo: String(datos.titulo).trim(),
            descripcion: String(datos.descripcion || "").trim(),
            categoria: Number(datos.categoria),
            ejecutorNombre: String(datos.ejecutorNombre || "").trim(),
            ejecutorOrganizacion: String(datos.ejecutorOrganizacion || "").trim(),
            meta: metaBig.toString(),
            recaudado: "0",
            pagado: "0",
            fechaLimiteAceptacion: Number(datos.fechaLimiteAceptacion),
            fechaLimiteFinanciacion: Number(datos.fechaLimiteFinanciacion),
            plazoRevision: Number(datos.plazoRevision),
            metadatosURI: String(datos.metadatosURI).trim(),
            metadatosHash: datos.metadatosHash,
            estado: ESTADOS_PROYECTO.EsperandoVerificador,
            hitoActual: 0,
            cantidadHitos: hitosGuardados.length,
            saldoReembolsable: "0",
            totalReembolsado: "0",
            creadoEn: ahora,
            hitos: hitosGuardados,
            transacciones: [
                {
                    tipo: "ProyectoCreado",
                    fecha: ahora,
                    hash: txHash,
                    detalle: `Proyecto #${nuevoId} creado en estado Esperando verificador`
                }
            ]
        };

        this.state.proyectos.unshift(nuevoProyecto);
        this._guardarEstado();

        return {
            id: nuevoId,
            txHash,
            etherscanUrl: `${ETHERSCAN_SEPOLIA_BASE}/tx/${txHash}`,
            proyecto: nuevoProyecto
        };
    }

    /**
     * Presenta o reenvía evidencia para el hito actual del proyecto.
     */
    async presentarEvidencia(id, indiceHito, enlace, hash) {
        const cuenta = this.state.cuentaActiva;
        if (!esDireccionEthereumValida(cuenta)) {
            throw new Error("Conecta una billetera para presentar evidencia.");
        }

        const p = this.state.proyectos.find((item) => item.id === Number(id));
        if (!p) throw new Error("Proyecto inexistente");
        if (p.ejecutor.toLowerCase() !== cuenta.toLowerCase()) {
            throw new Error("Solo el ejecutor");
        }
        if (p.estado !== ESTADOS_PROYECTO.EnEjecucion) {
            throw new Error("Accion no permitida en el estado actual");
        }
        if (Number(indiceHito) !== p.hitoActual) {
            throw new Error("Solo se puede presentar el hito actual");
        }

        const h = p.hitos[Number(indiceHito)];
        if (!h) throw new Error("Hito inexistente");
        if (h.estado !== ESTADOS_HITO.Pendiente && h.estado !== ESTADOS_HITO.Rechazado) {
            throw new Error("El hito ya esta en revision o aprobado");
        }

        const ahora = Math.floor(Date.now() / 1000);
        if (ahora > h.fechaLimite) {
            throw new Error("Plazo del hito vencido");
        }
        if (!enlace || !String(enlace).trim()) {
            throw new Error("Enlace de evidencia vacio");
        }
        if (!esHashBytes32Valido(hash)) {
            throw new Error("Hash de evidencia vacio o invalido");
        }

        await this._esperarConfirmacion();

        h.evidenciaURI = String(enlace).trim();
        h.evidenciaHash = hash;
        h.fechaEnvio = ahora;
        h.intentos += 1;
        h.estado = ESTADOS_HITO.EnRevision;

        const txHash = generarTxHashSimulado(`ev-${id}-${indiceHito}-${h.intentos}-${ahora}`);
        p.transacciones.unshift({
            tipo: "EvidenciaPresentada",
            fecha: ahora,
            hash: txHash,
            detalle: `Hito ${Number(indiceHito) + 1} enviado a revisión (intento #${h.intentos})`
        });

        this._guardarEstado();
        return {
            id: p.id,
            indiceHito: Number(indiceHito),
            intento: h.intentos,
            txHash,
            etherscanUrl: `${ETHERSCAN_SEPOLIA_BASE}/tx/${txHash}`,
            hito: { ...h }
        };
    }

    /**
     * Cancela un proyecto cuando el contrato lo permite (ej. EsperandoVerificador o Financiando).
     */
    async cancelarProyecto(id) {
        const cuenta = this.state.cuentaActiva;
        if (!esDireccionEthereumValida(cuenta)) {
            throw new Error("Conecta una billetera para cancelar.");
        }
        const p = this.state.proyectos.find((item) => item.id === Number(id));
        if (!p) throw new Error("Proyecto inexistente");
        if (p.ejecutor.toLowerCase() !== cuenta.toLowerCase()) {
            throw new Error("Solo el ejecutor puede cancelar desde este panel.");
        }

        const ahora = Math.floor(Date.now() / 1000);
        if (p.estado === ESTADOS_PROYECTO.EsperandoVerificador) {
            await this._esperarConfirmacion();
            p.estado = ESTADOS_PROYECTO.Anulado;
        } else if (p.estado === ESTADOS_PROYECTO.Financiando) {
            await this._esperarConfirmacion();
            p.estado = BigInt(p.recaudado) === 0n ? ESTADOS_PROYECTO.Anulado : ESTADOS_PROYECTO.Cancelado;
            p.saldoReembolsable = p.recaudado;
        } else if (p.estado === ESTADOS_PROYECTO.EnEjecucion) {
            const h = p.hitos[p.hitoActual];
            const revisionVigente = h && h.estado === ESTADOS_HITO.EnRevision && ahora <= h.fechaEnvio + p.plazoRevision;
            if (revisionVigente) {
                throw new Error("Revision vigente: no se puede cancelar");
            }
            await this._esperarConfirmacion();
            p.estado = ESTADOS_PROYECTO.Cancelado;
            p.saldoReembolsable = (BigInt(p.recaudado) - BigInt(p.pagado)).toString();
        } else {
            throw new Error("El proyecto no se puede cancelar en este estado");
        }

        const txHash = generarTxHashSimulado(`cancel-${id}-${ahora}`);
        p.transacciones.unshift({
            tipo: p.estado === ESTADOS_PROYECTO.Anulado ? "ProyectoAnulado" : "ProyectoCancelado",
            fecha: ahora,
            hash: txHash,
            detalle: `Proyecto detenido por el ejecutor`
        });
        this._guardarEstado();
        return { id: p.id, estado: p.estado, txHash };
    }
}

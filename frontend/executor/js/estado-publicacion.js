/**
 * Máquina de estados para la publicación de proyectos (NEW-01 + AUD-3-01 + AUD-3-02).
 *
 * Estados posibles:
 * - 'inicial':    listo para iniciar publicación.
 * - 'validando':  flujo de validación/confirmación en curso (reserva síncrona antes de cualquier await).
 * - 'enviando':   envío de transacción en curso (bloquea doble clic y concurrencia).
 * - 'incierta':   transacción emitida (`txHash` recibido), pero confirmación aún no verificada
 *                 (timeout/RPC). Conserva `txHash` y bloquea nuevos envíos.
 * - 'confirmada': transacción confirmada con `status === 1` (`proyectoId` asignado).
 */

/**
 * Determina si un error corresponde a una reversión definitiva en cadena (`status === 0` o `require`),
 * en contraste con un error de red/timeout donde la transacción aún podría confirmarse.
 * @param {any} error
 * @returns {boolean}
 */
export function esReversionDefinitiva(error) {
    if (!error) return false;
    if (error.origen === "contrato") return true;
    if (error.receipt && Number(error.receipt.status) === 0) return true;
    const texto = String(error.detalle || error.message || "").toLowerCase();
    return texto.includes("fue revertida en la blockchain") || texto.includes("status === 0");
}

export function crearControladorPublicacion() {
    let estado = "inicial";
    let txHash = null;
    let proyectoId = null;

    return {
        obtenerEstado() {
            return { estado, txHash, proyectoId };
        },

        puedeEnviar() {
            return estado === "inicial";
        },

        /**
         * Reserva síncronamente el flujo antes de cualquier `await` (validaciones, reloj, confirm).
         * @returns {boolean} true si esta llamada obtuvo el control exclusivo.
         */
        iniciarFlujo() {
            if (estado !== "inicial") return false;
            estado = "validando";
            return true;
        },

        /**
         * Libera el flujo únicamente si aún estaba en 'validando' (antes de enviar transacción).
         */
        cancelarFlujoPrevio() {
            if (estado === "validando") {
                estado = "inicial";
            }
        },

        /**
         * Ejecuta la publicación protegiendo contra doble clic y timeouts posteriores al envío.
         * @param {(alEnviar: (hash: string) => void) => Promise<{ id: number, hash?: string, enlaceExplorador?: string|null }>} enviarFn
         */
        async publicar(enviarFn) {
            if (estado !== "inicial" && estado !== "validando") {
                return { bloqueado: true, estado, txHash, proyectoId };
            }

            estado = "enviando";
            txHash = null;
            proyectoId = null;

            const registrarHash = (hash) => {
                if (!txHash && hash) {
                    txHash = String(hash);
                }
            };

            try {
                const resultado = await enviarFn(registrarHash);
                estado = "confirmada";
                txHash = resultado?.hash || txHash;
                proyectoId = resultado?.id ?? null;
                return { bloqueado: false, estado, txHash, proyectoId, resultado };
            } catch (error) {
                if (!txHash) {
                    // ESTADO A: error antes de emitir la transacción (ej. firma rechazada) -> permite reintentar
                    estado = "inicial";
                    return { bloqueado: false, estado, txHash: null, puedeReintentar: true, error };
                }

                if (esReversionDefinitiva(error)) {
                    // ESTADO D: reversión confirmada (status === 0 / require) -> limpia intento y permite reintentar
                    const hashFallido = txHash;
                    estado = "inicial";
                    txHash = null;
                    return {
                        bloqueado: false,
                        estado: "revertida",
                        txHash: hashFallido,
                        puedeReintentar: true,
                        error
                    };
                }

                // ESTADO B: transacción ya emitida, pero confirmación incierta (timeout/RPC) -> bloquea reenvío
                estado = "incierta";
                return { bloqueado: false, estado, txHash, puedeReintentar: false, error };
            }
        },

        /**
         * Consulta de solo lectura del recibo/estado real de `txHash` cuando el estado es 'incierta'.
         * Nunca envía una nueva transacción ni solicita firma.
         *
         * @param {(hash: string) => Promise<{ estado: 'pendiente'|'confirmada'|'revertida'|'desconocida', status: number|null, idProyecto?: number|null }>} obtenerEstadoTxFn
         */
        async consultarEstadoPendiente(obtenerEstadoTxFn) {
            if (estado !== "incierta" || !txHash) {
                return { encontrado: false, estado, txHash, proyectoId, puedeReintentar: false };
            }
            try {
                const res = await obtenerEstadoTxFn(txHash);
                if (res?.estado === "confirmada" && Number(res.status) === 1 && Number.isInteger(res.idProyecto) && res.idProyecto > 0) {
                    estado = "confirmada";
                    proyectoId = res.idProyecto;
                    return {
                        encontrado: true,
                        estado: "confirmada",
                        txHash,
                        proyectoId,
                        puedeReintentar: false
                    };
                }
                if (
                    res?.estado === "confirmada_sin_evento" ||
                    (res?.estado === "confirmada" && Number(res.status) === 1)
                ) {
                    // Transacción confirmada (status === 1), pero sin ProyectoCreado válido de HitoFund:
                    // mantener bloqueo ('incierta') y txHash sin inventar idProyecto ni permitir duplicados.
                    return {
                        encontrado: true,
                        estado: "confirmada_sin_evento",
                        estadoTx: "confirmada_sin_evento",
                        txHash,
                        proyectoId: null,
                        puedeReintentar: false
                    };
                }
                if (res?.estado === "revertida" && Number(res.status) === 0) {
                    const hashFallido = txHash;
                    estado = "inicial";
                    txHash = null;
                    proyectoId = null;
                    return {
                        encontrado: true,
                        estado: "revertida",
                        txHash: hashFallido,
                        proyectoId: null,
                        puedeReintentar: true
                    };
                }
                // 'pendiente' o 'desconocida': mantener estado 'incierta' y txHash
                return {
                    encontrado: false,
                    estado: "incierta",
                    estadoTx: res?.estado || "desconocida",
                    txHash,
                    proyectoId,
                    puedeReintentar: false
                };
            } catch (error) {
                // Error RPC o RED_INCORRECTA: mantener estado 'incierta' y txHash
                return {
                    encontrado: false,
                    estado: "incierta",
                    txHash,
                    proyectoId,
                    puedeReintentar: false,
                    error
                };
            }
        }
    };
}

/**
 * Coordina el flujo completo de publicación asegurando exclusión mutua síncrona
 * antes de cualquier `await` (obtenerCuenta, ahoraCadena, confirm, enviarTx).
 */
export async function ejecutarFlujoPublicacion({
    controlador,
    obtenerCuenta,
    obtenerTiempo,
    validarYConfirmar,
    enviarTransaccion,
    onBloqueoInicial,
    onValidacionFallida,
    onCanceladoUsuario,
    onConfirmada,
    onIncierta,
    onErrorReintentable
}) {
    if (!controlador.iniciarFlujo()) {
        return { bloqueado: true, estado: controlador.obtenerEstado().estado };
    }

    onBloqueoInicial();

    try {
        const cuenta = await obtenerCuenta();
        const ahora = await obtenerTiempo();
        const prep = await validarYConfirmar(cuenta, ahora);
        if (!prep.ok) {
            controlador.cancelarFlujoPrevio();
            if (prep.motivo === "cancelado") {
                onCanceladoUsuario();
                return { bloqueado: false, cancelado: true, estado: "inicial" };
            }
            onValidacionFallida(prep.errores || [], prep.erroresPorCampo || {});
            return { bloqueado: false, valido: false, estado: "inicial" };
        }

        const resPub = await controlador.publicar((alEnviar) =>
            enviarTransaccion(prep.datosProyecto, prep.hitos, alEnviar)
        );
        if (resPub.bloqueado) {
            return { bloqueado: true, estado: resPub.estado };
        }

        if (resPub.estado === "confirmada") {
            await onConfirmada(resPub);
        } else if (resPub.estado === "incierta") {
            onIncierta(resPub, cuenta);
        } else {
            onErrorReintentable(resPub);
        }
        return resPub;
    } catch (error) {
        controlador.cancelarFlujoPrevio();
        onErrorReintentable({ estado: "inicial", puedeReintentar: true, error });
        return { bloqueado: false, estado: "inicial", puedeReintentar: true, error };
    }
}

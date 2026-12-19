/**
 * Máquina de estados para la publicación de proyectos (NEW-01).
 *
 * Distingue explícitamente:
 * - 'inicial':    listo para publicar.
 * - 'enviando':   envío en curso (bloquea doble clic).
 * - 'incierta':   transacción emitida (`txHash` recibido), pero `tx.wait()` falló por timeout/RPC.
 *                 Conserva `txHash` y bloquea nuevos envíos para evitar duplicados.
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
         * Ejecuta la publicación protegiendo contra doble clic y timeouts posteriores al envío.
         * @param {(alEnviar: (hash: string) => void) => Promise<{ id: number, hash?: string, enlaceExplorador?: string|null }>} enviarFn
         */
        async publicar(enviarFn) {
            if (estado !== "inicial") {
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
         * Consulta de solo lectura por `txHash` cuando el estado es 'incierta'.
         * Nunca envía una nueva transacción.
         * @param {(filtro: { cuenta?: string }) => Promise<Array<{ nombre: string, hashTx: string, idProyecto: number|null }>>} obtenerHistorialFn
         * @param {string} [cuenta]
         */
        async consultarEstadoPendiente(obtenerHistorialFn, cuenta) {
            if (estado !== "incierta" || !txHash) {
                return { encontrado: false, estado, txHash, proyectoId };
            }
            try {
                const eventos = await obtenerHistorialFn(cuenta ? { cuenta } : {});
                const ev = (eventos || []).find(
                    (e) =>
                        e.nombre === "ProyectoCreado" &&
                        typeof e.hashTx === "string" &&
                        e.hashTx.toLowerCase() === txHash.toLowerCase()
                );
                if (ev) {
                    estado = "confirmada";
                    proyectoId = ev.idProyecto;
                    return { encontrado: true, estado, txHash, proyectoId };
                }
            } catch {
                // Si el RPC sigue fallando, se conserva el estado 'incierta' y el txHash
            }
            return { encontrado: false, estado, txHash, proyectoId };
        }
    };
}

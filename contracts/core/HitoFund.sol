// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./HitoFundTypes.sol";

/// @title HitoFund · contrato principal (Estudiante 1 · Módulo 01)
/// @notice Custodia aportes en un token ERC-20 y los libera al ejecutor hito por hito,
///         solo cuando el verificador aprueba. Si el proyecto se detiene, devuelve
///         a cada aportante su parte del saldo no pagado.
/// @dev Ninguna regla depende del HTML: todo se valida aquí con msg.sender y require.
///      No hay owner ni función de retiro administrativo.
contract HitoFund is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_HITOS = 10;

    IERC20 public immutable token;

    uint256 public totalProyectos; // los ids empiezan en 1

    mapping(uint256 => Proyecto) private proyectos;
    mapping(uint256 => Hito[]) private hitos;
    mapping(uint256 => address[]) private aportantes;

    // id de proyecto => cuenta => monto aportado
    mapping(uint256 => mapping(address => uint256)) public aportes;
    // id de proyecto => cuenta => ya retiró su reembolso
    mapping(uint256 => mapping(address => bool)) public reembolsado;
    // id de proyecto => cuántos aportantes ya retiraron
    mapping(uint256 => uint256) private reembolsosHechos;

    // ---------------- Eventos ----------------
    event ProyectoCreado(uint256 indexed id, address indexed ejecutor, address indexed verificador, uint256 meta, Categoria categoria);
    event EncargoAceptado(uint256 indexed id, address indexed verificador);
    event EncargoRechazado(uint256 indexed id, address indexed verificador);
    event ProyectoAnulado(uint256 indexed id, address indexed por);
    event AporteRealizado(uint256 indexed id, address indexed aportante, uint256 monto, uint256 recaudado);
    event FinanciacionCompletada(uint256 indexed id, uint256 recaudado);
    event FinanciacionFallida(uint256 indexed id, uint256 recaudado);
    event EvidenciaPresentada(uint256 indexed id, uint256 indexed indiceHito, string enlace, bytes32 hash, uint256 intento);
    event HitoAprobado(uint256 indexed id, uint256 indexed indiceHito, uint256 monto, address ejecutor);
    event HitoRechazado(uint256 indexed id, uint256 indexed indiceHito, string motivo);
    event ProyectoCompletado(uint256 indexed id, uint256 pagado);
    event ProyectoCancelado(uint256 indexed id, address indexed por, uint256 saldoReembolsable);
    event ReembolsoRetirado(uint256 indexed id, address indexed aportante, uint256 monto);

    // ---------------- Modificadores ----------------
    modifier existe(uint256 id) {
        require(id > 0 && id <= totalProyectos, "Proyecto inexistente");
        _;
    }

    modifier soloEjecutor(uint256 id) {
        require(msg.sender == proyectos[id].ejecutor, "Solo el ejecutor");
        _;
    }

    modifier soloVerificador(uint256 id) {
        require(msg.sender == proyectos[id].verificador, "Solo el verificador designado");
        _;
    }

    modifier enEstado(uint256 id, EstadoProyecto estado) {
        require(proyectos[id].estado == estado, "Accion no permitida en el estado actual");
        _;
    }

    constructor(address direccionToken) {
        require(direccionToken != address(0), "Token invalido");
        token = IERC20(direccionToken);
    }

    // =====================================================================
    // 1. Creación (ejecutor)
    // =====================================================================

    /// @notice Registra un proyecto. Queda en EsperandoVerificador.
    /// @param datos Título, categoría, verificador, meta, fechas, plazo de revisión y metadatos.
    /// @param entregables Descripción corta de cada hito, en orden.
    /// @param montos Monto de cada hito en unidades mínimas (6 decimales). Su suma = datos.meta.
    /// @param fechasLimite Fecha límite (unix, segundos) para presentar cada hito, en orden creciente.
    function crearProyecto(
        DatosProyecto calldata datos,
        string[] calldata entregables,
        uint256[] calldata montos,
        uint256[] calldata fechasLimite
    ) external returns (uint256 id) {
        require(bytes(datos.titulo).length > 0, "Titulo vacio");
        require(datos.verificador != address(0), "Verificador invalido");
        require(datos.verificador != msg.sender, "El verificador no puede ser el ejecutor");
        require(datos.fechaLimiteAceptacion > block.timestamp, "La aceptacion debe vencer en el futuro");
        require(datos.fechaLimiteFinanciacion > datos.fechaLimiteAceptacion, "Financiacion debe vencer despues de la aceptacion");
        require(datos.plazoRevision > 0, "Plazo de revision invalido");
        require(bytes(datos.metadatosURI).length > 0, "Enlace de metadatos vacio");
        require(datos.metadatosHash != bytes32(0), "Hash de metadatos vacio");

        id = ++totalProyectos;
        _guardarHitos(id, datos.meta, datos.fechaLimiteFinanciacion, entregables, montos, fechasLimite);

        Proyecto storage p = proyectos[id];
        p.id = id;
        p.ejecutor = msg.sender;
        p.verificador = datos.verificador;
        p.titulo = datos.titulo;
        p.categoria = datos.categoria;
        p.meta = datos.meta;
        p.fechaLimiteAceptacion = datos.fechaLimiteAceptacion;
        p.fechaLimiteFinanciacion = datos.fechaLimiteFinanciacion;
        p.plazoRevision = datos.plazoRevision;
        p.metadatosURI = datos.metadatosURI;
        p.metadatosHash = datos.metadatosHash;
        p.estado = EstadoProyecto.EsperandoVerificador;
        p.cantidadHitos = montos.length;
        p.creadoEn = block.timestamp;

        emit ProyectoCreado(id, msg.sender, datos.verificador, datos.meta, datos.categoria);
    }

    function _guardarHitos(
        uint256 id,
        uint256 meta,
        uint256 fechaLimiteFinanciacion,
        string[] calldata entregables,
        uint256[] calldata montos,
        uint256[] calldata fechasLimite
    ) private {
        uint256 n = montos.length;
        require(n >= 1 && n <= MAX_HITOS, "Debe tener entre 1 y 10 hitos");
        require(entregables.length == n && fechasLimite.length == n, "Listas de hitos de distinto tamanio");

        uint256 suma = 0;
        uint256 fechaAnterior = fechaLimiteFinanciacion;
        for (uint256 i = 0; i < n; i++) {
            require(montos[i] > 0, "Monto de hito debe ser positivo");
            require(bytes(entregables[i]).length > 0, "Entregable vacio");
            require(fechasLimite[i] > fechaAnterior, "Fechas de hitos fuera de orden");
            suma += montos[i];
            fechaAnterior = fechasLimite[i];

            Hito storage h = hitos[id].push();
            h.entregable = entregables[i];
            h.monto = montos[i];
            h.fechaLimite = fechasLimite[i];
            h.estado = EstadoHito.Pendiente;
        }
        require(suma == meta, "La suma de los hitos debe ser igual a la meta");
    }

    // =====================================================================
    // 2. Aceptación del encargo (verificador)
    // =====================================================================

    function aceptarVerificador(uint256 id)
        external existe(id) soloVerificador(id) enEstado(id, EstadoProyecto.EsperandoVerificador)
    {
        require(block.timestamp <= proyectos[id].fechaLimiteAceptacion, "Plazo de aceptacion vencido");
        proyectos[id].estado = EstadoProyecto.Financiando;
        emit EncargoAceptado(id, msg.sender);
    }

    /// @notice El verificador declina el encargo: el proyecto queda Anulado (no tiene fondos).
    function rechazarEncargo(uint256 id)
        external existe(id) soloVerificador(id) enEstado(id, EstadoProyecto.EsperandoVerificador)
    {
        proyectos[id].estado = EstadoProyecto.Anulado;
        emit EncargoRechazado(id, msg.sender);
        emit ProyectoAnulado(id, msg.sender);
    }

    /// @notice Cualquiera puede anular un proyecto cuyo verificador no aceptó a tiempo.
    function resolverAceptacionVencida(uint256 id)
        external existe(id) enEstado(id, EstadoProyecto.EsperandoVerificador)
    {
        require(block.timestamp > proyectos[id].fechaLimiteAceptacion, "El plazo de aceptacion sigue vigente");
        proyectos[id].estado = EstadoProyecto.Anulado;
        emit ProyectoAnulado(id, msg.sender);
    }

    // =====================================================================
    // 3. Financiación (aportantes)
    // =====================================================================

    /// @notice Aporta tokens. Antes hay que llamar approve(direccionHitoFund, monto) en el token.
    function depositar(uint256 id, uint256 monto)
        external nonReentrant existe(id) enEstado(id, EstadoProyecto.Financiando)
    {
        Proyecto storage p = proyectos[id];
        require(block.timestamp <= p.fechaLimiteFinanciacion, "Plazo de financiacion vencido");
        require(msg.sender != p.ejecutor && msg.sender != p.verificador, "El ejecutor y el verificador no pueden aportar");
        require(monto > 0, "El monto debe ser positivo");
        require(p.recaudado + monto <= p.meta, "El aporte supera lo que falta para la meta");
        require(token.balanceOf(msg.sender) >= monto, "Saldo de token insuficiente");
        require(token.allowance(msg.sender, address(this)) >= monto, "Primero aprueba (approve) el monto");

        // Efectos antes de la transferencia
        if (aportes[id][msg.sender] == 0) {
            aportantes[id].push(msg.sender);
        }
        aportes[id][msg.sender] += monto;
        p.recaudado += monto;
        bool completa = p.recaudado == p.meta;
        if (completa) {
            p.estado = EstadoProyecto.EnEjecucion;
        }

        token.safeTransferFrom(msg.sender, address(this), monto);

        emit AporteRealizado(id, msg.sender, monto, p.recaudado);
        if (completa) {
            emit FinanciacionCompletada(id, p.recaudado);
        }
    }

    /// @notice Cualquiera puede marcar como Fallido un proyecto que no llegó a la meta a tiempo.
    ///         Cada aportante recupera el 100% de lo que aportó.
    function resolverFinanciacionVencida(uint256 id)
        external existe(id) enEstado(id, EstadoProyecto.Financiando)
    {
        Proyecto storage p = proyectos[id];
        require(block.timestamp > p.fechaLimiteFinanciacion, "La financiacion sigue vigente");
        p.estado = EstadoProyecto.Fallido;
        p.saldoReembolsable = p.recaudado;
        emit FinanciacionFallida(id, p.recaudado);
    }

    // =====================================================================
    // 4. Evidencias y revisión
    // =====================================================================

    /// @param indiceHito Debe ser el hito actual (los hitos se resuelven en orden, desde 0).
    /// @param hash SHA-256 del archivo de evidencia (0x + 64 hex).
    function presentarEvidencia(uint256 id, uint256 indiceHito, string calldata enlace, bytes32 hash)
        external existe(id) soloEjecutor(id) enEstado(id, EstadoProyecto.EnEjecucion)
    {
        Proyecto storage p = proyectos[id];
        require(indiceHito == p.hitoActual, "Solo se puede presentar el hito actual");
        Hito storage h = hitos[id][indiceHito];
        require(h.estado == EstadoHito.Pendiente || h.estado == EstadoHito.Rechazado, "El hito ya esta en revision o aprobado");
        require(block.timestamp <= h.fechaLimite, "Plazo del hito vencido");
        require(bytes(enlace).length > 0, "Enlace de evidencia vacio");
        require(hash != bytes32(0), "Hash de evidencia vacio");

        h.evidenciaURI = enlace;
        h.evidenciaHash = hash;
        h.fechaEnvio = block.timestamp;
        h.intentos += 1;
        h.estado = EstadoHito.EnRevision;

        emit EvidenciaPresentada(id, indiceHito, enlace, hash, h.intentos);
    }

    /// @notice Aprueba el hito actual y paga su monto al ejecutor.
    function aprobarHito(uint256 id)
        external nonReentrant existe(id) soloVerificador(id) enEstado(id, EstadoProyecto.EnEjecucion)
    {
        Proyecto storage p = proyectos[id];
        uint256 indice = p.hitoActual;
        Hito storage h = hitos[id][indice];
        require(h.estado == EstadoHito.EnRevision, "El hito actual no esta en revision");
        require(block.timestamp <= h.fechaEnvio + p.plazoRevision, "Plazo de revision vencido");

        // Efectos antes de la transferencia
        h.estado = EstadoHito.Aprobado;
        p.pagado += h.monto;
        p.hitoActual = indice + 1;
        bool terminado = p.hitoActual == p.cantidadHitos;
        if (terminado) {
            p.estado = EstadoProyecto.Completado;
        }

        token.safeTransfer(p.ejecutor, h.monto);

        emit HitoAprobado(id, indice, h.monto, p.ejecutor);
        if (terminado) {
            emit ProyectoCompletado(id, p.pagado);
        }
    }

    /// @notice Rechaza la entrega actual con un motivo. El ejecutor puede reenviar antes de su fecha límite.
    function rechazarHito(uint256 id, string calldata motivo)
        external existe(id) soloVerificador(id) enEstado(id, EstadoProyecto.EnEjecucion)
    {
        Proyecto storage p = proyectos[id];
        require(bytes(motivo).length > 0, "El motivo es obligatorio");
        Hito storage h = hitos[id][p.hitoActual];
        require(h.estado == EstadoHito.EnRevision, "El hito actual no esta en revision");
        require(block.timestamp <= h.fechaEnvio + p.plazoRevision, "Plazo de revision vencido");

        h.estado = EstadoHito.Rechazado;
        h.motivoRechazo = motivo;

        emit HitoRechazado(id, p.hitoActual, motivo);
    }

    // =====================================================================
    // 5. Cancelación y reembolsos
    // =====================================================================

    /// @notice Detiene el proyecto y congela el saldo no pagado para reembolsarlo.
    ///  - EsperandoVerificador: solo el ejecutor; queda Anulado.
    ///  - Financiando: solo el ejecutor; Cancelado (o Anulado si nadie aportó).
    ///  - EnEjecucion: nunca mientras una revisión esté vigente. El ejecutor puede desistir;
    ///    el verificador o un aportante solo si el hito actual o su revisión vencieron.
    function cancelar(uint256 id) external existe(id) {
        Proyecto storage p = proyectos[id];

        if (p.estado == EstadoProyecto.EsperandoVerificador) {
            require(msg.sender == p.ejecutor, "Solo el ejecutor");
            p.estado = EstadoProyecto.Anulado;
            emit ProyectoAnulado(id, msg.sender);
            return;
        }

        if (p.estado == EstadoProyecto.Financiando) {
            require(msg.sender == p.ejecutor, "Solo el ejecutor puede cancelar durante la financiacion");
            if (p.recaudado == 0) {
                p.estado = EstadoProyecto.Anulado;
                emit ProyectoAnulado(id, msg.sender);
                return;
            }
        } else if (p.estado == EstadoProyecto.EnEjecucion) {
            Hito storage h = hitos[id][p.hitoActual];
            bool revisionVigente = h.estado == EstadoHito.EnRevision
                && block.timestamp <= h.fechaEnvio + p.plazoRevision;
            require(!revisionVigente, "Revision vigente: no se puede cancelar");

            if (msg.sender != p.ejecutor) {
                require(msg.sender == p.verificador || aportes[id][msg.sender] > 0, "Sin permiso para cancelar");
                require(_hayVencimiento(p, h), "No hay causal de cancelacion");
            }
        } else {
            revert("El proyecto no se puede cancelar en este estado");
        }

        p.estado = EstadoProyecto.Cancelado;
        p.saldoReembolsable = p.recaudado - p.pagado;
        emit ProyectoCancelado(id, msg.sender, p.saldoReembolsable);
    }

    /// @notice Cada aportante retira su parte del saldo congelado, una sola vez.
    ///         El último en retirar recibe también el residuo del redondeo.
    function retirarReembolso(uint256 id) external nonReentrant existe(id) {
        Proyecto storage p = proyectos[id];
        require(p.estado == EstadoProyecto.Cancelado || p.estado == EstadoProyecto.Fallido, "No hay reembolsos en este estado");
        require(aportes[id][msg.sender] > 0, "No aportaste a este proyecto");
        require(!reembolsado[id][msg.sender], "Ya retiraste tu reembolso");

        uint256 monto = _calcularReembolso(id, msg.sender);

        // Efectos antes de la transferencia
        reembolsado[id][msg.sender] = true;
        reembolsosHechos[id] += 1;
        p.totalReembolsado += monto;

        if (monto > 0) {
            token.safeTransfer(msg.sender, monto);
        }
        emit ReembolsoRetirado(id, msg.sender, monto);
    }

    // =====================================================================
    // 6. Lecturas
    // =====================================================================

    function obtenerProyecto(uint256 id) external view existe(id) returns (Proyecto memory) {
        return proyectos[id];
    }

    function obtenerHitos(uint256 id) external view existe(id) returns (Hito[] memory) {
        return hitos[id];
    }

    function obtenerHito(uint256 id, uint256 indiceHito) external view existe(id) returns (Hito memory) {
        require(indiceHito < hitos[id].length, "Hito inexistente");
        return hitos[id][indiceHito];
    }

    function obtenerAportantes(uint256 id) external view existe(id) returns (address[] memory) {
        return aportantes[id];
    }

    /// @notice Cuánto recibiría hoy `cuenta` si retira su reembolso (0 si no corresponde).
    function reembolsoDisponible(uint256 id, address cuenta) external view existe(id) returns (uint256) {
        Proyecto storage p = proyectos[id];
        if (p.estado != EstadoProyecto.Cancelado && p.estado != EstadoProyecto.Fallido) return 0;
        if (aportes[id][cuenta] == 0 || reembolsado[id][cuenta]) return 0;
        return _calcularReembolso(id, cuenta);
    }

    /// @notice true si el hito actual (o su revisión) ya venció. Sirve para mostrar el botón de cancelar.
    function hayVencimiento(uint256 id) external view existe(id) returns (bool) {
        Proyecto storage p = proyectos[id];
        if (p.estado != EstadoProyecto.EnEjecucion) return false;
        return _hayVencimiento(p, hitos[id][p.hitoActual]);
    }

    // ---------------- Internas ----------------

    function _hayVencimiento(Proyecto storage p, Hito storage h) private view returns (bool) {
        if (h.estado == EstadoHito.EnRevision) {
            return block.timestamp > h.fechaEnvio + p.plazoRevision;
        }
        return block.timestamp > h.fechaLimite;
    }

    function _calcularReembolso(uint256 id, address cuenta) private view returns (uint256) {
        Proyecto storage p = proyectos[id];
        if (p.recaudado == 0) return 0;
        // Último aportante en retirar: recibe lo que queda (incluye el residuo del redondeo).
        if (reembolsosHechos[id] + 1 == aportantes[id].length) {
            return p.saldoReembolsable - p.totalReembolsado;
        }
        return (aportes[id][cuenta] * p.saldoReembolsable) / p.recaudado;
    }
}

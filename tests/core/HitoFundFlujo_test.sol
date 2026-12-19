// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "remix_tests.sol";
import "./BaseHitoFund.sol";

// Creación, aceptación, financiación, evidencias y revisión.
contract HitoFundFlujoTest is BaseHitoFund {
    function testCrearRegistraElProyectoYSusHitos() public {
        uint256 antes = fondo.totalProyectos();
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        Proyecto memory p = fondo.obtenerProyecto(id);

        Assert.equal(id, antes + 1, "Id incorrecto");
        Assert.equal(p.ejecutor, address(ejecutor), "Ejecutor incorrecto");
        Assert.equal(p.verificador, address(verificador), "Verificador incorrecto");
        Assert.equal(p.meta, 100 * UN_TOKEN, "Meta incorrecta");
        Assert.equal(p.cantidadHitos, uint256(2), "Deben ser dos hitos");
        Assert.equal(uint256(p.estado), uint256(EstadoProyecto.EsperandoVerificador), "Estado inicial incorrecto");
        Assert.equal(fondo.obtenerHito(id, 1).monto, 60 * UN_TOKEN, "Monto del segundo hito incorrecto");
    }

    function testCrearRechazaDatosInvalidos() public {
        DatosProyecto memory datos = _datos(90 * UN_TOKEN);
        Assert.ok(
            _revierte(ejecutor, _datosCrear(datos, 40 * UN_TOKEN, 60 * UN_TOKEN),
                "La suma de los hitos debe ser igual a la meta"),
            "Acepto hitos que no suman la meta"
        );
        datos = _datos(100 * UN_TOKEN);
        datos.verificador = address(ejecutor);
        Assert.ok(
            _revierte(ejecutor, _datosCrear(datos, 40 * UN_TOKEN, 60 * UN_TOKEN),
                "El verificador no puede ser el ejecutor"),
            "El ejecutor pudo ser su propio verificador"
        );
        datos = _datos(100 * UN_TOKEN);
        datos.metadatosHash = bytes32(0);
        Assert.ok(
            _revierte(ejecutor, _datosCrear(datos, 40 * UN_TOKEN, 60 * UN_TOKEN), "Hash de metadatos vacio"),
            "Acepto un hash vacio"
        );
        datos = _datos(100 * UN_TOKEN);
        Assert.ok(
            _revierte(ejecutor, _datosCrear(datos, 0, 100 * UN_TOKEN), "Monto de hito debe ser positivo"),
            "Acepto un hito sin monto"
        );
    }

    function testSoloElVerificadorAceptaYUnaSolaVez() public {
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        bytes memory aceptar = abi.encodeCall(HitoFund.aceptarVerificador, (id));

        Assert.ok(_revierte(tercero, aceptar, "Solo el verificador designado"), "Acepto un tercero");
        _hacer(verificador, aceptar);
        Assert.equal(_estado(id), uint256(EstadoProyecto.Financiando), "Debe abrirse la financiacion");
        Assert.ok(_revierte(verificador, aceptar, "Accion no permitida en el estado actual"), "Acepto dos veces");
    }

    function testRechazarElEncargoAnulaElProyecto() public {
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        _hacer(verificador, abi.encodeCall(HitoFund.rechazarEncargo, (id)));
        Assert.equal(_estado(id), uint256(EstadoProyecto.Anulado), "Debe quedar Anulado");
    }

    function testNoSeCierraUnPlazoVigente() public {
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.resolverAceptacionVencida, (id)),
                "El plazo de aceptacion sigue vigente"),
            "Se anulo con la aceptacion vigente"
        );
        _hacer(verificador, abi.encodeCall(HitoFund.aceptarVerificador, (id)));
        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.resolverFinanciacionVencida, (id)),
                "La financiacion sigue vigente"),
            "Fallo con la financiacion vigente"
        );
    }

    function testDepositoValidaRolMontoYAutorizacion() public {
        uint256 id = _aceptado(40 * UN_TOKEN, 60 * UN_TOKEN);
        bytes memory uno = abi.encodeCall(HitoFund.depositar, (id, UN_TOKEN));

        Assert.ok(_revierte(ejecutor, uno, "El ejecutor y el verificador no pueden aportar"), "Aporto el ejecutor");
        Assert.ok(_revierte(verificador, uno, "El ejecutor y el verificador no pueden aportar"), "Aporto el verificador");
        Assert.ok(
            _revierte(aportanteA, abi.encodeCall(HitoFund.depositar, (id, 0)), "El monto debe ser positivo"),
            "Acepto un aporte de cero"
        );
        Assert.ok(
            _revierte(aportanteA, abi.encodeCall(HitoFund.depositar, (id, 101 * UN_TOKEN)),
                "El aporte supera lo que falta para la meta"),
            "Acepto un aporte mayor que la meta"
        );
        Assert.ok(_revierte(aportanteA, uno, "Primero aprueba (approve) el monto"), "Aporto sin approve");
        Assert.ok(_revierte(tercero, uno, "Saldo de token insuficiente"), "Aporto sin saldo");
    }

    function testCompletarLaMetaPasaAEjecucion() public {
        uint256 custodiaAntes = token.balanceOf(address(fondo));
        uint256 id = _financiado();

        Assert.equal(_estado(id), uint256(EstadoProyecto.EnEjecucion), "Debe pasar a EnEjecucion");
        Assert.equal(fondo.aportes(id, address(aportanteA)), 70 * UN_TOKEN, "Aporte de A incorrecto");
        Assert.equal(fondo.obtenerAportantes(id).length, uint256(2), "Deben ser dos aportantes");
        Assert.equal(token.balanceOf(address(fondo)) - custodiaAntes, 100 * UN_TOKEN, "Custodia incorrecta");
        Assert.ok(!fondo.hayVencimiento(id), "No debe haber vencimientos");
    }

    function testSoloElEjecutorPresentaElHitoActual() public {
        uint256 id = _financiado();
        bytes32 hash = keccak256("evidencia");

        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.presentarEvidencia, (id, 0, "enlace", hash)), "Solo el ejecutor"),
            "Presento un tercero"
        );
        Assert.ok(
            _revierte(ejecutor, abi.encodeCall(HitoFund.presentarEvidencia, (id, 1, "enlace", hash)),
                "Solo se puede presentar el hito actual"),
            "Se salto un hito"
        );
        Assert.ok(
            _revierte(ejecutor, abi.encodeCall(HitoFund.presentarEvidencia, (id, 0, "enlace", bytes32(0))),
                "Hash de evidencia vacio"),
            "Acepto un hash vacio"
        );
        _presentar(id, 0);
        Assert.equal(uint256(fondo.obtenerHito(id, 0).estado), uint256(EstadoHito.EnRevision), "Debe quedar en revision");
    }

    function testAprobarCadaHitoPagaYCompleta() public {
        uint256 id = _financiado();
        uint256 antes = token.balanceOf(address(ejecutor));

        _presentar(id, 0);
        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.aprobarHito, (id)), "Solo el verificador designado"),
            "Aprobo un tercero"
        );
        _aprobar(id);
        Assert.equal(token.balanceOf(address(ejecutor)) - antes, 40 * UN_TOKEN, "Primer pago incorrecto");

        _presentar(id, 1);
        _aprobar(id);
        Assert.equal(token.balanceOf(address(ejecutor)) - antes, 100 * UN_TOKEN, "Pago total incorrecto");
        Assert.equal(_estado(id), uint256(EstadoProyecto.Completado), "Debe quedar Completado");
        Assert.equal(fondo.reembolsoDisponible(id, address(aportanteA)), uint256(0), "No hay nada que devolver");
    }

    function testRechazarExigeMotivoYPermiteReenviar() public {
        uint256 id = _financiado();
        _presentar(id, 0);

        Assert.ok(
            _revierte(verificador, abi.encodeCall(HitoFund.rechazarHito, (id, "")), "El motivo es obligatorio"),
            "Rechazo sin motivo"
        );
        _hacer(verificador, abi.encodeCall(HitoFund.rechazarHito, (id, "Falta el diagrama")));
        Hito memory h = fondo.obtenerHito(id, 0);
        Assert.equal(uint256(h.estado), uint256(EstadoHito.Rechazado), "Debe quedar Rechazado");
        Assert.equal(h.motivoRechazo, "Falta el diagrama", "Motivo incorrecto");

        _presentar(id, 0);
        Assert.equal(fondo.obtenerHito(id, 0).intentos, uint256(2), "Deben ser dos intentos");
    }

    function testProyectoOHitoInexistente() public {
        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.obtenerProyecto, (999999)), "Proyecto inexistente"),
            "Leyo un proyecto inexistente"
        );
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        Assert.ok(
            _revierte(tercero, abi.encodeCall(HitoFund.obtenerHito, (id, 2)), "Hito inexistente"),
            "Leyo un hito inexistente"
        );
    }
}

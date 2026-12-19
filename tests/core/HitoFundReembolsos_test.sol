// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "remix_tests.sol";
import "./BaseHitoFund.sol";

// Cancelación y reembolsos. Los casos que necesitan un plazo vencido no se pueden probar aquí
// (Remix Unit Testing no adelanta el reloj): los cubre el simulador en tests/e2e.
contract HitoFundReembolsosTest is BaseHitoFund {
    function testCancelarAntesDeAceptarAnula() public {
        uint256 id = _crear(40 * UN_TOKEN, 60 * UN_TOKEN);
        Assert.ok(
            _revierte(verificador, abi.encodeCall(HitoFund.cancelar, (id)), "Solo el ejecutor"),
            "Cancelo el verificador"
        );
        _cancelar(ejecutor, id);
        Assert.equal(_estado(id), uint256(EstadoProyecto.Anulado), "Debe quedar Anulado");
    }

    function testCancelarSinAportesAnula() public {
        uint256 id = _aceptado(40 * UN_TOKEN, 60 * UN_TOKEN);
        _cancelar(ejecutor, id);
        Assert.equal(_estado(id), uint256(EstadoProyecto.Anulado), "Sin aportes debe quedar Anulado");
    }

    function testCancelarEnFinanciacionDevuelveTodo() public {
        uint256 id = _aceptado(40 * UN_TOKEN, 60 * UN_TOKEN);
        _aportar(aportanteA, id, 25 * UN_TOKEN);
        Assert.ok(
            _revierte(aportanteA, abi.encodeCall(HitoFund.cancelar, (id)),
                "Solo el ejecutor puede cancelar durante la financiacion"),
            "Cancelo un aportante"
        );
        _cancelar(ejecutor, id);
        Assert.equal(_estado(id), uint256(EstadoProyecto.Cancelado), "Debe quedar Cancelado");
        Assert.equal(_retirar(aportanteA, id), 25 * UN_TOKEN, "Reembolso incorrecto");
    }

    function testNoSeCancelaConRevisionVigente() public {
        uint256 id = _financiado();
        _presentar(id, 0);
        Assert.ok(
            _revierte(ejecutor, abi.encodeCall(HitoFund.cancelar, (id)), "Revision vigente: no se puede cancelar"),
            "Cancelo el ejecutor"
        );
        Assert.ok(
            _revierte(verificador, abi.encodeCall(HitoFund.cancelar, (id)), "Revision vigente: no se puede cancelar"),
            "Cancelo el verificador"
        );
    }

    function testSinVencimientoNoCancelanVerificadorNiAportante() public {
        uint256 id = _financiado();
        bytes memory cancelar = abi.encodeCall(HitoFund.cancelar, (id));

        Assert.ok(_revierte(verificador, cancelar, "No hay causal de cancelacion"), "Cancelo el verificador");
        Assert.ok(_revierte(aportanteA, cancelar, "No hay causal de cancelacion"), "Cancelo un aportante");
        Assert.ok(_revierte(tercero, cancelar, "Sin permiso para cancelar"), "Cancelo un tercero");
    }

    function testSeReparteSoloLoNoPagadoEnProporcion() public {
        uint256 id = _financiado();
        _presentar(id, 0);
        _aprobar(id);
        _cancelar(ejecutor, id);

        Assert.equal(fondo.obtenerProyecto(id).saldoReembolsable, 60 * UN_TOKEN, "Saldo congelado incorrecto");
        Assert.equal(fondo.reembolsoDisponible(id, address(aportanteA)), 42 * UN_TOKEN, "Parte de A incorrecta");
        Assert.equal(_retirar(aportanteA, id), 42 * UN_TOKEN, "Reembolso de A incorrecto");
        Assert.equal(_retirar(aportanteB, id), 18 * UN_TOKEN, "Reembolso de B incorrecto");
        Assert.equal(fondo.obtenerProyecto(id).totalReembolsado, 60 * UN_TOKEN, "Total devuelto incorrecto");
    }

    function testElUltimoRecibeElResiduoDelRedondeo() public {
        uint256 id = _aceptado(30 * UN_TOKEN, 70 * UN_TOKEN);
        _aportar(aportanteA, id, 1);
        _aportar(aportanteB, id, 33_333_333);
        _aportar(aportanteC, id, 66_666_666);
        _presentar(id, 0);
        _aprobar(id);
        _cancelar(ejecutor, id);

        Assert.equal(_retirar(aportanteA, id), uint256(0), "La unidad minima redondea a cero");
        Assert.equal(_retirar(aportanteB, id), uint256(23_333_333), "Reembolso de B incorrecto");
        Assert.equal(_retirar(aportanteC, id), uint256(46_666_667), "El ultimo debe recibir el residuo");
    }

    function testReembolsoUnaSolaVezYSoloParaAportantes() public {
        uint256 id = _financiado();
        bytes memory retirar = abi.encodeCall(HitoFund.retirarReembolso, (id));

        Assert.ok(_revierte(aportanteA, retirar, "No hay reembolsos en este estado"), "Retiro sin cancelar");
        _cancelar(ejecutor, id);
        Assert.ok(_revierte(tercero, retirar, "No aportaste a este proyecto"), "Retiro un tercero");
        _retirar(aportanteA, id);
        Assert.ok(fondo.reembolsado(id, address(aportanteA)), "Debe quedar marcado");
        Assert.ok(_revierte(aportanteA, retirar, "Ya retiraste tu reembolso"), "Retiro dos veces");
    }
}

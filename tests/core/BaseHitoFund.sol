// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../../contracts/token/HitoFundToken.sol";
import "../../contracts/core/HitoFund.sol";

// Cada instancia tiene una dirección distinta y llama a los contratos en su propio nombre.
contract CuentaPrueba {
    function ejecutar(address destino, bytes calldata datos) external returns (bool exito, bytes memory respuesta) {
        (exito, respuesta) = destino.call(datos);
    }
}

// Montaje y acciones comunes de las pruebas. Todo es `internal`: Remix trata como prueba
// cualquier función pública del contrato de pruebas.
// El despliegue va en el constructor para que el código de HitoFund no cuente en el tamaño
// del contrato de pruebas (límite EIP-170).
abstract contract BaseHitoFund {
    uint256 internal constant UN_TOKEN = 1_000_000;

    HitoFundToken internal token;
    HitoFund internal fondo;
    CuentaPrueba internal ejecutor;
    CuentaPrueba internal verificador;
    CuentaPrueba internal aportanteA;
    CuentaPrueba internal aportanteB;
    CuentaPrueba internal aportanteC;
    CuentaPrueba internal tercero;

    constructor() {
        token = new HitoFundToken();
        fondo = new HitoFund(address(token));
        ejecutor = new CuentaPrueba();
        verificador = new CuentaPrueba();
        aportanteA = new CuentaPrueba();
        aportanteB = new CuentaPrueba();
        aportanteC = new CuentaPrueba();
        tercero = new CuentaPrueba();
        _faucet(aportanteA);
        _faucet(aportanteB);
        _faucet(aportanteC);
    }

    function _faucet(CuentaPrueba cuenta) private {
        _llamar(cuenta, address(token), abi.encodeCall(HitoFundToken.faucet, ()));
    }

    // Llamada que debe funcionar: si revierte, la prueba falla con el mismo motivo.
    function _llamar(CuentaPrueba cuenta, address destino, bytes memory datos)
        private returns (bytes memory respuesta)
    {
        bool exito;
        (exito, respuesta) = cuenta.ejecutar(destino, datos);
        if (!exito) {
            assembly {
                revert(add(respuesta, 32), mload(respuesta))
            }
        }
    }

    function _hacer(CuentaPrueba cuenta, bytes memory datos) internal returns (bytes memory) {
        return _llamar(cuenta, address(fondo), datos);
    }

    // true si HitoFund revierte exactamente con ese motivo de `require`.
    function _revierte(CuentaPrueba cuenta, bytes memory datos, string memory motivo) internal returns (bool) {
        (bool exito, bytes memory respuesta) = cuenta.ejecutar(address(fondo), datos);
        return !exito && keccak256(respuesta) == keccak256(abi.encodeWithSignature("Error(string)", motivo));
    }

    // ---------------- Datos de un proyecto de dos hitos ----------------

    function _datos(uint256 meta) internal view returns (DatosProyecto memory) {
        return DatosProyecto({
            titulo: "Proyecto de prueba",
            categoria: Categoria.Universitario,
            verificador: address(verificador),
            meta: meta,
            fechaLimiteAceptacion: block.timestamp + 1 days,
            fechaLimiteFinanciacion: block.timestamp + 2 days,
            plazoRevision: 1 days,
            metadatosURI: "https://gist.githubusercontent.com/demo/raw/metadata.json",
            metadatosHash: keccak256("metadatos")
        });
    }

    function _entregables() internal pure returns (string[] memory lista) {
        lista = new string[](2);
        lista[0] = "Prototipo";
        lista[1] = "Informe";
    }

    function _montos(uint256 primero, uint256 segundo) internal pure returns (uint256[] memory lista) {
        lista = new uint256[](2);
        lista[0] = primero;
        lista[1] = segundo;
    }

    function _fechas() internal view returns (uint256[] memory lista) {
        lista = new uint256[](2);
        lista[0] = block.timestamp + 3 days;
        lista[1] = block.timestamp + 4 days;
    }

    function _datosCrear(DatosProyecto memory datos, uint256 primero, uint256 segundo)
        internal view returns (bytes memory)
    {
        return abi.encodeCall(HitoFund.crearProyecto, (datos, _entregables(), _montos(primero, segundo), _fechas()));
    }

    // ---------------- Pasos del flujo ----------------

    function _crear(uint256 primero, uint256 segundo) internal returns (uint256) {
        bytes memory respuesta = _hacer(ejecutor, _datosCrear(_datos(primero + segundo), primero, segundo));
        return abi.decode(respuesta, (uint256));
    }

    /// Proyecto aceptado por el verificador, en financiación.
    function _aceptado(uint256 primero, uint256 segundo) internal returns (uint256 id) {
        id = _crear(primero, segundo);
        _hacer(verificador, abi.encodeCall(HitoFund.aceptarVerificador, (id)));
    }

    function _autorizar(CuentaPrueba cuenta, uint256 monto) internal {
        _llamar(cuenta, address(token), abi.encodeCall(IERC20.approve, (address(fondo), monto)));
    }

    function _aportar(CuentaPrueba cuenta, uint256 id, uint256 monto) internal {
        _autorizar(cuenta, monto);
        _hacer(cuenta, abi.encodeCall(HitoFund.depositar, (id, monto)));
    }

    /// Hitos de 40 y 60 htPEN, financiado con 70 de A y 30 de B.
    function _financiado() internal returns (uint256 id) {
        id = _aceptado(40 * UN_TOKEN, 60 * UN_TOKEN);
        _aportar(aportanteA, id, 70 * UN_TOKEN);
        _aportar(aportanteB, id, 30 * UN_TOKEN);
    }

    function _presentar(uint256 id, uint256 indice) internal {
        _hacer(ejecutor, abi.encodeCall(
            HitoFund.presentarEvidencia, (id, indice, "https://drive.google.com/file/d/demo/view", keccak256("evidencia"))
        ));
    }

    function _aprobar(uint256 id) internal {
        _hacer(verificador, abi.encodeCall(HitoFund.aprobarHito, (id)));
    }

    function _cancelar(CuentaPrueba cuenta, uint256 id) internal {
        _hacer(cuenta, abi.encodeCall(HitoFund.cancelar, (id)));
    }

    /// Retira el reembolso y devuelve cuánto entró en la cuenta.
    function _retirar(CuentaPrueba cuenta, uint256 id) internal returns (uint256) {
        uint256 antes = token.balanceOf(address(cuenta));
        _hacer(cuenta, abi.encodeCall(HitoFund.retirarReembolso, (id)));
        return token.balanceOf(address(cuenta)) - antes;
    }

    function _estado(uint256 id) internal view returns (uint256) {
        return uint256(fondo.obtenerProyecto(id).estado);
    }
}

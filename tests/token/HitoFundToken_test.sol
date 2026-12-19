// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "remix_tests.sol";
import "../../contracts/token/HitoFundToken.sol";
import "./CuentaPruebaToken.sol";

contract HitoFundTokenTest {
    uint256 private constant UN_TOKEN = 1_000_000;
    uint256 private constant CANTIDAD_FAUCET = 5_000 * UN_TOKEN;

    HitoFundToken private token;
    CuentaPruebaToken private cuentaA;
    CuentaPruebaToken private cuentaB;

    function beforeEach() public {
        token = new HitoFundToken();
        cuentaA = new CuentaPruebaToken();
        cuentaB = new CuentaPruebaToken();
    }

    function testMetadatosYDecimales() public {
        Assert.equal(token.name(), "HitoFund Sol de Prueba", "Nombre del token incorrecto");
        Assert.equal(token.symbol(), "htPEN", "Simbolo incorrecto");
        Assert.equal(uint256(token.decimals()), uint256(6), "Deben ser seis decimales");
    }

    function testSuministroInicialYOwner() public {
        Assert.equal(token.owner(), address(this), "El creador debe ser el owner");
        Assert.equal(token.totalSupply(), uint256(0), "Suministro inicial distinto de cero");
        Assert.equal(token.balanceOf(address(this)), uint256(0), "El owner no recibe tokens al crear");
        Assert.equal(token.balanceOf(address(cuentaA)), uint256(0), "Una cuenta nueva empieza sin tokens");
    }

    function testMintAutorizado() public {
        token.mint(address(cuentaA), 12 * UN_TOKEN);
        Assert.equal(token.balanceOf(address(cuentaA)), 12 * UN_TOKEN, "Saldo incorrecto tras mint");
        Assert.equal(token.totalSupply(), 12 * UN_TOKEN, "Suministro incorrecto tras mint");
        Assert.equal(token.balanceOf(address(this)), uint256(0), "El mint debe beneficiar al destinatario");
    }

    function testMintNoAutorizado() public {
        try cuentaA.mint(token, UN_TOKEN) {
            Assert.ok(false, "Una cuenta distinta del owner pudo mintear");
        } catch (bytes memory motivo) {
            Assert.ok(
                keccak256(motivo) == keccak256(abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", address(cuentaA))),
                "Se esperaba OwnableUnauthorizedAccount"
            );
        }
        Assert.equal(token.totalSupply(), uint256(0), "El mint fallido cambio el suministro");
        Assert.equal(token.balanceOf(address(cuentaA)), uint256(0), "El mint fallido cambio el saldo");
    }

    function testMintDeCero() public {
        try token.mint(address(cuentaA), 0) {
            Assert.ok(false, "Se acepto mintear cero");
        } catch Error(string memory motivo) {
            Assert.equal(motivo, "El monto debe ser positivo", "Motivo incorrecto");
        } catch {
            Assert.ok(false, "Se esperaba el error de monto positivo");
        }
        Assert.equal(token.totalSupply(), uint256(0), "El suministro debe seguir en cero");
        Assert.equal(token.balanceOf(address(cuentaA)), uint256(0), "El saldo debe seguir en cero");
    }

    function testFaucetYPlazoRegistrado() public {
        Assert.equal(token.CANTIDAD_FAUCET(), CANTIDAD_FAUCET, "Cantidad de faucet incorrecta");
        Assert.equal(token.ESPERA_FAUCET(), uint256(24 hours), "Espera incorrecta");
        Assert.ok(token.puedeUsarFaucet(address(cuentaA)), "Una cuenta nueva debe poder usar el faucet");
        Assert.equal(token.ultimoFaucet(address(cuentaA)), uint256(0), "No debe haber un uso previo");
        Assert.equal(token.proximoFaucet(address(cuentaA)), uint256(0), "No debe haber una espera previa");

        cuentaA.faucet(token);

        Assert.equal(token.balanceOf(address(cuentaA)), CANTIDAD_FAUCET, "El faucet debe entregar 5000 htPEN");
        Assert.equal(token.totalSupply(), CANTIDAD_FAUCET, "El faucet debe aumentar el suministro");
        Assert.equal(token.ultimoFaucet(address(cuentaA)), block.timestamp, "Ultimo uso incorrecto");
        Assert.equal(token.proximoFaucet(address(cuentaA)), block.timestamp + 24 hours, "Proximo uso incorrecto");
        Assert.ok(!token.puedeUsarFaucet(address(cuentaA)), "La cuenta debe quedar en espera");
    }

    function testSegundoFaucetInmediatoRechazado() public {
        cuentaA.faucet(token);
        uint256 primerUso = token.ultimoFaucet(address(cuentaA));

        try cuentaA.faucet(token) {
            Assert.ok(false, "Se permitio un segundo faucet inmediato");
        } catch Error(string memory motivo) {
            Assert.equal(motivo, "Espera 24 horas entre usos del faucet", "Motivo incorrecto");
        } catch {
            Assert.ok(false, "Se esperaba el error de espera del faucet");
        }
        Assert.equal(token.ultimoFaucet(address(cuentaA)), primerUso, "El intento fallido cambio la fecha");
        Assert.equal(token.balanceOf(address(cuentaA)), CANTIDAD_FAUCET, "El intento fallido cambio el saldo");
        Assert.equal(token.totalSupply(), CANTIDAD_FAUCET, "El intento fallido cambio el suministro");
    }

    function testFaucetIndependientePorCuenta() public {
        cuentaA.faucet(token);
        Assert.ok(token.puedeUsarFaucet(address(cuentaB)), "Otra cuenta debe conservar su acceso al faucet");
        cuentaB.faucet(token);
        Assert.equal(token.balanceOf(address(cuentaA)), CANTIDAD_FAUCET, "Saldo A incorrecto");
        Assert.equal(token.balanceOf(address(cuentaB)), CANTIDAD_FAUCET, "Saldo B incorrecto");
        Assert.equal(token.totalSupply(), 2 * CANTIDAD_FAUCET, "Suministro de dos faucets incorrecto");
    }

    function testTransferenciaYConservacionDeSuministro() public {
        token.mint(address(cuentaA), 10 * UN_TOKEN);
        Assert.ok(cuentaA.transfer(token, address(cuentaB), 1_500_000), "La transferencia debe devolver true");
        Assert.equal(token.balanceOf(address(cuentaA)), uint256(8_500_000), "Saldo emisor incorrecto");
        Assert.equal(token.balanceOf(address(cuentaB)), uint256(1_500_000), "Saldo receptor incorrecto");
        Assert.equal(token.totalSupply(), 10 * UN_TOKEN, "Transferir no debe cambiar el suministro");
    }

    function testTransferenciaSinSaldo() public {
        try cuentaA.transfer(token, address(cuentaB), UN_TOKEN) returns (bool) {
            Assert.ok(false, "Una transferencia sin saldo debe revertir");
        } catch (bytes memory motivo) {
            Assert.ok(
                keccak256(motivo) == keccak256(abi.encodeWithSignature("ERC20InsufficientBalance(address,uint256,uint256)", address(cuentaA), 0, UN_TOKEN)),
                "Se esperaba ERC20InsufficientBalance"
            );
        }
        Assert.equal(token.balanceOf(address(cuentaB)), uint256(0), "El receptor no debe recibir tokens");
    }

    function testAllowanceYTransferFrom() public {
        token.mint(address(cuentaA), 10 * UN_TOKEN);
        Assert.equal(token.allowance(address(cuentaA), address(cuentaB)), uint256(0), "Allowance inicial incorrecto");

        Assert.ok(cuentaA.approve(token, address(cuentaB), 3 * UN_TOKEN), "Approve debe devolver true");
        Assert.equal(token.allowance(address(cuentaA), address(cuentaB)), 3 * UN_TOKEN, "Allowance incorrecto");
        Assert.equal(token.balanceOf(address(cuentaA)), 10 * UN_TOKEN, "Approve no mueve tokens");

        cuentaA.approve(token, address(cuentaB), 2 * UN_TOKEN);
        Assert.equal(token.allowance(address(cuentaA), address(cuentaB)), 2 * UN_TOKEN, "Approve reemplaza el allowance");
        Assert.ok(cuentaB.transferFrom(token, address(cuentaA), address(cuentaB), UN_TOKEN), "TransferFrom debe devolver true");
        Assert.equal(token.allowance(address(cuentaA), address(cuentaB)), UN_TOKEN, "Allowance restante incorrecto");
        Assert.equal(token.balanceOf(address(cuentaA)), 9 * UN_TOKEN, "Saldo origen incorrecto");
        Assert.equal(token.balanceOf(address(cuentaB)), UN_TOKEN, "Saldo destino incorrecto");
        Assert.equal(token.totalSupply(), 10 * UN_TOKEN, "TransferFrom no debe cambiar el suministro");
    }

    function testTransferFromSinAllowanceSuficiente() public {
        token.mint(address(cuentaA), 10 * UN_TOKEN);
        cuentaA.approve(token, address(cuentaB), UN_TOKEN);

        try cuentaB.transferFrom(token, address(cuentaA), address(cuentaB), 2 * UN_TOKEN) returns (bool) {
            Assert.ok(false, "TransferFrom sin allowance suficiente debe revertir");
        } catch (bytes memory motivo) {
            Assert.ok(
                keccak256(motivo) == keccak256(abi.encodeWithSignature("ERC20InsufficientAllowance(address,uint256,uint256)", address(cuentaB), UN_TOKEN, 2 * UN_TOKEN)),
                "Se esperaba ERC20InsufficientAllowance"
            );
        }
        Assert.equal(token.allowance(address(cuentaA), address(cuentaB)), UN_TOKEN, "El intento fallido cambio el allowance");
        Assert.equal(token.balanceOf(address(cuentaA)), 10 * UN_TOKEN, "El intento fallido cambio el saldo origen");
        Assert.equal(token.balanceOf(address(cuentaB)), uint256(0), "El intento fallido cambio el saldo destino");
    }
}

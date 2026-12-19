// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../../contracts/token/HitoFundToken.sol";

// Cada instancia tiene una dirección distinta y llama al token en su propio nombre.
contract CuentaPruebaToken {
    function mint(HitoFundToken token, uint256 monto) external {
        token.mint(address(this), monto);
    }

    function faucet(HitoFundToken token) external {
        token.faucet();
    }

    function transfer(HitoFundToken token, address destino, uint256 monto) external returns (bool) {
        return token.transfer(destino, monto);
    }

    function approve(HitoFundToken token, address spender, uint256 monto) external returns (bool) {
        return token.approve(spender, monto);
    }

    function transferFrom(HitoFundToken token, address origen, address destino, uint256 monto)
        external returns (bool)
    {
        return token.transferFrom(origen, destino, monto);
    }
}

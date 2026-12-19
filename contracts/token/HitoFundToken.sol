// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @title HitoFundToken (htPEN) · token de demostración (Estudiante 2 · Módulo 02)
/// @notice ERC-20 de 6 decimales sin valor real. Cada billetera puede pedir
///         tokens al faucet una vez cada 24 horas; el owner puede mintear.
/// @dev El gas se sigue pagando en SepoliaETH: este token no sirve para gas.
contract HitoFundToken is ERC20, Ownable {
    uint256 public constant CANTIDAD_FAUCET = 5_000 * 10 ** 6; // 5,000 htPEN
    uint256 public constant ESPERA_FAUCET = 24 hours;

    mapping(address => uint256) public ultimoFaucet;

    event FaucetUsado(address indexed cuenta, uint256 monto);

    constructor() ERC20("HitoFund Sol de Prueba", "htPEN") Ownable(msg.sender) {}

    /// @notice 6 decimales: 1 htPEN = 1,000,000 unidades mínimas.
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Entrega CANTIDAD_FAUCET a quien llama, una vez cada 24 horas.
    function faucet() external {
        require(puedeUsarFaucet(msg.sender), "Espera 24 horas entre usos del faucet");
        ultimoFaucet[msg.sender] = block.timestamp;
        _mint(msg.sender, CANTIDAD_FAUCET);
        emit FaucetUsado(msg.sender, CANTIDAD_FAUCET);
    }

    /// @notice Solo el owner. `monto` en unidades mínimas (1 htPEN = 1,000,000).
    function mint(address to, uint256 monto) external onlyOwner {
        require(monto > 0, "El monto debe ser positivo");
        _mint(to, monto);
    }

    function puedeUsarFaucet(address cuenta) public view returns (bool) {
        return ultimoFaucet[cuenta] == 0 || block.timestamp >= ultimoFaucet[cuenta] + ESPERA_FAUCET;
    }

    /// @notice Momento (unix) desde el que `cuenta` puede volver a usar el faucet.
    function proximoFaucet(address cuenta) external view returns (uint256) {
        if (ultimoFaucet[cuenta] == 0) return 0;
        return ultimoFaucet[cuenta] + ESPERA_FAUCET;
    }
}

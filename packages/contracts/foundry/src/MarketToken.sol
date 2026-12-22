// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "../lib/openzeppelin-contracts/contracts/token/ERC20/ERC20.sol";

/// @notice Fixed-supply testnet token. The deployer receives the full supply
/// so they can seed the airdrop, staking rewards, and initial liquidity.
contract MarketToken is ERC20 {
    uint256 public constant INITIAL_SUPPLY = 1_000_000_000 ether;

    constructor(address treasury) ERC20("Market", "MARKET") {
        require(treasury != address(0), "zero treasury");
        _mint(treasury, INITIAL_SUPPLY);
    }
}

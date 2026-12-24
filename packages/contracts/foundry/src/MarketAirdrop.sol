// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "../lib/openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "../lib/openzeppelin-contracts/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Open, rate-limited MARKET faucet for testnet onboarding.
contract MarketAirdrop {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    uint256 public constant CLAIM_AMOUNT = 100 ether;
    uint256 public constant CLAIM_PERIOD = 1 days;
    mapping(address => uint256) public nextClaimAt;
    event Claimed(address indexed account, uint256 amount, uint256 nextClaimAt);

    constructor(IERC20 token_) { require(address(token_) != address(0), "zero token"); token = token_; }

    function claim() external {
        require(block.timestamp >= nextClaimAt[msg.sender], "claim cooling down");
        nextClaimAt[msg.sender] = block.timestamp + CLAIM_PERIOD;
        token.safeTransfer(msg.sender, CLAIM_AMOUNT);
        emit Claimed(msg.sender, CLAIM_AMOUNT, nextClaimAt[msg.sender]);
    }
}

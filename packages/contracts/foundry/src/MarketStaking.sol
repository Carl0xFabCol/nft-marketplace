// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "../lib/openzeppelin-contracts/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "../lib/openzeppelin-contracts/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "../lib/openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";

/// @notice Single-token staking pool with rewards supplied by the deployer.
contract MarketStaking is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    uint256 public constant REWARD_RATE = 1e15; // 0.001 MARKET per staked MARKET per day, scaled by 1e18
    uint256 public constant DAY = 1 days;
    struct Position { uint256 amount; uint256 accrued; uint256 updatedAt; }
    mapping(address => Position) public positions;
    uint256 public totalStaked;
    event Staked(address indexed account, uint256 amount);
    event Unstaked(address indexed account, uint256 amount);
    event RewardsClaimed(address indexed account, uint256 amount);

    constructor(IERC20 token_) { require(address(token_) != address(0), "zero token"); token = token_; }

    function earned(address account) public view returns (uint256) {
        Position memory p = positions[account];
        return p.accrued + (p.amount * (block.timestamp - p.updatedAt) * REWARD_RATE / 1e18 / DAY);
    }

    function _checkpoint(address account) internal {
        Position storage p = positions[account];
        if (p.updatedAt != 0) p.accrued = earned(account);
        p.updatedAt = block.timestamp;
    }

    function stake(uint256 amount) external nonReentrant {
        require(amount != 0, "zero amount"); _checkpoint(msg.sender);
        positions[msg.sender].amount += amount; totalStaked += amount;
        token.safeTransferFrom(msg.sender, address(this), amount); emit Staked(msg.sender, amount);
    }

    function unstake(uint256 amount) external nonReentrant {
        require(amount != 0 && positions[msg.sender].amount >= amount, "invalid amount"); _checkpoint(msg.sender);
        positions[msg.sender].amount -= amount; totalStaked -= amount;
        token.safeTransfer(msg.sender, amount); emit Unstaked(msg.sender, amount);
    }

    function claimRewards() external nonReentrant {
        _checkpoint(msg.sender); uint256 amount = positions[msg.sender].accrued;
        require(amount != 0, "no rewards"); positions[msg.sender].accrued = 0;
        require(token.balanceOf(address(this)) >= totalStaked + amount, "reward reserve low");
        token.safeTransfer(msg.sender, amount); emit RewardsClaimed(msg.sender, amount);
    }
}

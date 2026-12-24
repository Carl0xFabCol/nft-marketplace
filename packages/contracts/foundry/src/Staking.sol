// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice MarketplaceCore and MarketplaceBids: they note what they owe, and only the account itself can pull it.
interface IFeeSource {
    function pendingWithdrawals(address account) external view returns (uint256);
    function withdraw() external;
}

/**
 * @title Staking
 * @notice Stake the protocol token and earn, in ETH, the fees of the marketplace.
 * @dev Based on github.com/Carl0xFabCol/StakingApp. docs/STAKING_AUDIT.md lists what changed and why.
 *      Meant to be the `feeReceiver` of the marketplace. Any other ETH sent here is shared out too.
 *      The staking token must be a plain ERC-20: no transfer fees, no rebasing.
 */
contract Staking is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct LockedBalance {
        uint256 balance;
        uint256 unlockTimestamp;
    }

    /// @dev The wait is what makes it pointless to stake for a moment, right before a large fee.
    uint256 public constant MIN_LOCK_DURATION = 1 days;
    uint256 public constant MAX_LOCK_DURATION = 30 days;
    uint256 private constant PRECISION = 1e18;

    IERC20 public immutable stakingToken;
    IFeeSource public immutable core;
    IFeeSource public immutable bids;

    uint256 public minStakingAmount;
    uint256 public lockDuration = 7 days;
    uint256 public totalStaked;
    uint256 public rewardPerToken;
    /// @notice ETH that is not anybody's yet: it arrived with nobody staking, or is left over from rounding.
    uint256 public undistributed;

    mapping(address => uint256) public userBalance;
    mapping(address => LockedBalance) public userLockedBalance;
    mapping(address => uint256) public claimedRewards;
    mapping(address => uint256) public rewards;
    mapping(address => uint256) public rewardPerTokenPaid;

    event Staked(address indexed user, uint256 amount);
    event RequestWithdraw(address indexed user, uint256 amount, uint256 unlockTimestamp);
    event Withdrawn(address indexed user, uint256 amount);
    event EthReceived(address indexed from, uint256 amount);
    event RewardsClaimed(address indexed user, uint256 amount);
    event LockDurationChanged(uint256 newDuration);
    event MinStakingAmountChanged(uint256 newAmount);

    error InvalidAddress();
    error ZeroAmount();
    error BelowMinimumStake(uint256 minimum);
    error StakeTooLow(uint256 staked);
    error LockedBalanceTooLow(uint256 locked);
    error StillLocked(uint256 unlockTimestamp);
    error NoRewards();
    error FeesNotCollected();
    error InvalidLockDuration(uint256 minimum, uint256 maximum);
    error TransferFailed();

    constructor(address stakingToken_, address core_, address bids_, address owner_, uint256 minStakingAmount_) Ownable(owner_) {
        // An address without code would make every stake and every withdrawal request fail.
        if (stakingToken_.code.length == 0 || core_.code.length == 0 || bids_.code.length == 0) revert InvalidAddress();
        stakingToken = IERC20(stakingToken_);
        core = IFeeSource(core_);
        bids = IFeeSource(bids_);
        minStakingAmount = minStakingAmount_;
    }

    /// @dev Fees that were already waiting belong to those staking until now, so they are shared out first.
    modifier updateRewards(address user) {
        _collectFees();
        rewards[user] = earned(user);
        rewardPerTokenPaid[user] = rewardPerToken;
        _;
    }

    // ─── Staking ────────────────────────────────────────────────────────────────

    function stake(uint256 amount) external nonReentrant updateRewards(msg.sender) {
        if (amount == 0) revert ZeroAmount();
        if (amount < minStakingAmount) revert BelowMinimumStake(minStakingAmount);
        // Core refuses to pay while it is in the middle of a sale. Whoever staked from inside one
        // would get a share of fees from before their time.
        if (pendingFees() != 0) revert FeesNotCollected();
        totalStaked += amount;
        userBalance[msg.sender] += amount;
        stakingToken.safeTransferFrom(msg.sender, address(this), amount);
        emit Staked(msg.sender, amount);
    }

    /// @notice Stops earning with `amount` and starts its wait. Tokens that already served theirs are sent right away.
    /// @dev Tokens still waiting start again, together with the new ones.
    function requestWithdraw(uint256 amount) external nonReentrant updateRewards(msg.sender) {
        if (amount == 0) revert ZeroAmount();
        uint256 staked = userBalance[msg.sender];
        if (amount > staked) revert StakeTooLow(staked);

        LockedBalance storage locked = userLockedBalance[msg.sender];
        uint256 ready = block.timestamp >= locked.unlockTimestamp ? locked.balance : 0;
        uint256 unlockTimestamp = block.timestamp + lockDuration;

        totalStaked -= amount;
        userBalance[msg.sender] = staked - amount;
        locked.balance = locked.balance - ready + amount;
        locked.unlockTimestamp = unlockTimestamp;
        emit RequestWithdraw(msg.sender, amount, unlockTimestamp);

        if (ready != 0) _sendTokens(ready);
    }

    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        LockedBalance storage locked = userLockedBalance[msg.sender];
        if (amount > locked.balance) revert LockedBalanceTooLow(locked.balance);
        if (block.timestamp < locked.unlockTimestamp) revert StillLocked(locked.unlockTimestamp);
        locked.balance -= amount;
        _sendTokens(amount);
    }

    function _sendTokens(uint256 amount) private {
        stakingToken.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    // ─── Rewards ────────────────────────────────────────────────────────────────

    function claimRewards() external nonReentrant updateRewards(msg.sender) {
        uint256 amount = rewards[msg.sender];
        if (amount == 0) revert NoRewards();
        rewards[msg.sender] = 0;
        claimedRewards[msg.sender] += amount;
        (bool success, ) = msg.sender.call{value: amount}("");
        if (!success) revert TransferFailed();
        emit RewardsClaimed(msg.sender, amount);
    }

    /// @notice Brings in the fees the marketplace owes to the stakers. Anyone can call it.
    function collectFees() external nonReentrant {
        _collectFees();
    }

    /// @notice Shares the ETH out among those staking at this moment.
    receive() external payable {
        _distribute(msg.value);
        emit EthReceived(msg.sender, msg.value);
    }

    /// @notice Rewards of `user` that have already arrived.
    function earned(address user) public view returns (uint256) {
        return _earnedAt(user, rewardPerToken);
    }

    /// @notice What claimRewards would pay `user` now, fees still waiting in the marketplace included.
    function claimable(address user) external view returns (uint256) {
        (uint256 perToken, ) = _split(pendingFees() + undistributed);
        return _earnedAt(user, rewardPerToken + perToken);
    }

    /// @notice Fees that wait in the marketplace for someone to collect them.
    function pendingFees() public view returns (uint256) {
        return core.pendingWithdrawals(address(this)) + bids.pendingWithdrawals(address(this));
    }

    function _earnedAt(address user, uint256 perToken) private view returns (uint256) {
        return (userBalance[user] * (perToken - rewardPerTokenPaid[user])) / PRECISION + rewards[user];
    }

    function _collectFees() private {
        _pull(core);
        _pull(bids);
        _distribute(0);
    }

    /// @dev A marketplace that fails must not keep anybody from leaving.
    function _pull(IFeeSource source) private {
        if (source.pendingWithdrawals(address(this)) == 0) return;
        try source.withdraw() {} catch {}
    }

    function _distribute(uint256 amount) private {
        (uint256 perToken, uint256 left) = _split(amount + undistributed);
        rewardPerToken += perToken;
        undistributed = left;
    }

    /// @return perToken what each staked token gets, scaled by PRECISION
    /// @return left what cannot be shared out exactly, or everything if nobody is staking
    function _split(uint256 amount) private view returns (uint256 perToken, uint256 left) {
        if (totalStaked == 0) return (0, amount);
        perToken = (amount * PRECISION) / totalStaked;
        // Rounded up: over several payments the stakers can add up the fractions of a wei.
        left = amount - (perToken * totalStaked + PRECISION - 1) / PRECISION;
    }

    // ─── Owner ──────────────────────────────────────────────────────────────────

    /// @notice Applies to requests from now on. Those already waiting keep their date.
    function changeLockDuration(uint256 newDuration) external onlyOwner {
        if (newDuration < MIN_LOCK_DURATION || newDuration > MAX_LOCK_DURATION) {
            revert InvalidLockDuration(MIN_LOCK_DURATION, MAX_LOCK_DURATION);
        }
        lockDuration = newDuration;
        emit LockDurationChanged(newDuration);
    }

    function changeMinStakingAmount(uint256 newAmount) external onlyOwner {
        minStakingAmount = newAmount;
        emit MinStakingAmountChanged(newAmount);
    }
}

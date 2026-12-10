// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title Faucet
 * @notice Testnet faucet for the marketplace demo. Anyone can fund it by
 *         sending native currency; every wallet can claim CLAIM_AMOUNT once
 *         per CLAIM_PERIOD (rolling window from its last claim).
 * @dev Ownerless on purpose: no admin keys, no withdraw. Funds sent here can
 *      only leave through claim(). Testnet use only; a determined user can
 *      always farm a faucet with many wallets, the per-wallet limit just keeps
 *      honest use fair.
 */
contract Faucet {
    uint256 public constant CLAIM_AMOUNT = 0.1 ether;
    uint256 public constant CLAIM_PERIOD = 7 days;

    /// Timestamp of each wallet's last claim (0 = never claimed).
    mapping(address => uint256) public lastClaimAt;
    /// Lifetime total claimed per wallet, for display.
    mapping(address => uint256) public totalClaimed;

    event Funded(address indexed from, uint256 amount);
    event Claimed(address indexed to, uint256 amount, uint256 nextClaimAt);

    error ClaimTooSoon(uint256 nextClaimAt);
    error FaucetEmpty(uint256 balance);
    error TransferFailed();

    receive() external payable {
        emit Funded(msg.sender, msg.value);
    }

    /// Sends CLAIM_AMOUNT to the caller.
    function claim() external {
        uint256 next = nextClaimAt(msg.sender);
        if (block.timestamp < next) revert ClaimTooSoon(next);
        if (address(this).balance < CLAIM_AMOUNT) revert FaucetEmpty(address(this).balance);

        // Effects before the transfer (CEI): a re-entrant claim() sees the
        // new timestamp and reverts with ClaimTooSoon.
        lastClaimAt[msg.sender] = block.timestamp;
        totalClaimed[msg.sender] += CLAIM_AMOUNT;
        uint256 newNext = block.timestamp + CLAIM_PERIOD;
        emit Claimed(msg.sender, CLAIM_AMOUNT, newNext);

        (bool ok, ) = payable(msg.sender).call{value: CLAIM_AMOUNT}("");
        if (!ok) revert TransferFailed();
    }

    /// Earliest timestamp at which `account` can claim (0 if it never claimed).
    function nextClaimAt(address account) public view returns (uint256) {
        uint256 last = lastClaimAt[account];
        return last == 0 ? 0 : last + CLAIM_PERIOD;
    }

    /// True when `account` is off cooldown and the faucet holds a full claim.
    function canClaim(address account) external view returns (bool) {
        return block.timestamp >= nextClaimAt(account) && address(this).balance >= CLAIM_AMOUNT;
    }
}

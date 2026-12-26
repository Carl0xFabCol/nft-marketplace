# Audit of the staking contract

`packages/contracts/foundry/src/Staking.sol` comes from [StakingApp](https://github.com/Carl0xFabCol/StakingApp). It has been reviewed twice, by an AI assistant and not by a third party. Get a third-party audit before it holds real money.

- **2026-12-22:** StakingApp at commit `caf8701`. The original must not be deployed. A first corrected version was made here.
- **2026-12-24:** that corrected version, at commit `20b7448`. It handed out each payment at once, which left two ways to take the rewards of others (N-01 and N-02). It was never deployed.

**Result:** the current contract fixes both reviews, and no finding is left open. What it does not protect from is listed [below](#what-stays-as-it-is). It is the contract of StakingApp at commit `92570f7`; only the comment that points to this report differs.

## Findings

| | Severity | Finding |
|---|---|---|
| S-01 | High | A stake that leaves keeps taking its share of the rewards |
| S-02 | High | The fees of the marketplace cannot arrive |
| S-03 | Medium | With nobody staking, rewards are rejected |
| S-04 | Medium | The owner can trap every stake |
| S-05 | Medium | A new withdrawal request locks tokens that had finished waiting |
| S-06 | Low | Token transfers are not checked |
| S-07 | Medium | Staking right before a payout takes most of it |
| S-08 | Info | Unused state, silent changes, one-step ownership |
| N-01 | High | The first to stake takes everything that was waiting |
| N-02 | Medium | A payment can be sandwiched in one block |

### S-01. A stake that leaves keeps taking its share

`requestWithdraw` lowered the balance of the user but not `totalStaked`. Rewards are divided by `totalStaked`, so the part of a stake that left went to nobody and stayed in the contract forever. A wallet that staked 10,000 tokens and left, ten times, got its tokens back and left the only real staker with 0.01 ETH of a payout of 10.

**Fix:** `requestWithdraw` lowers `totalStaked` too.

### S-02. The fees of the marketplace cannot arrive

MarketplaceCore and MarketplaceBids do not send fees. They note them in `pendingWithdrawals`, and only the receiver itself can pull them with `withdraw()`. The original never called it, and only accepted ETH from its owner.

**Fix:** `collectFees()` pulls from both and anyone can call it. Staking, leaving and claiming do it first. `receive()` accepts ETH from anyone and shares it out.

### S-03. With nobody staking, rewards are rejected

`receive()` divided by `totalStaked`, which is zero.

**Fix:** the ETH waits in `undistributed`, with the clock of its payment stopped, until somebody stakes.

### S-04. The owner can trap every stake

`changeLockDuration` had no limit. With a large enough value, `block.timestamp + lockDuration` overflowed and nobody could request a withdrawal any more.

**Fix:** between 1 and 30 days, and only for new requests.

### S-05. A new request locks tokens that had finished waiting

All the requests of a user share one date. Asking for 1 token more after the 7 days locked the 90 that were ready for another 7.

**Fix:** a new request first sends the tokens that are ready. Those still waiting do start again with the new ones, and the app says so.

### S-06. Token transfers are not checked

With a token that returns `false` instead of reverting, `stake` gave a stake for free. MARKET reverts, so it was not affected.

**Fix:** `SafeERC20`.

### S-07. Staking right before a payout takes most of it

Rewards went to whoever was staking at that moment.

**Fix:** rewards are paid over time, see N-02. The first correction shared out the fees that were waiting before a new stake counted, which did not cover ETH sent directly.

### S-08. Smaller points

`admin` was never used and `ChangeStakingPeriod` never emitted. Parameters changed without an event. Rounding leftovers were lost. Ownership moved in one step. The pragma was open and the SPDX line misspelled. All fixed.

### N-01. The first to stake takes everything that was waiting

The next stake received all of `undistributed`. With 10 ETH waiting, a wallet that staked 1 MARKET and claimed right away took the 10 ETH. MARKET is given away in the airdrop, so it cost nothing. The first review accepted this and asked the owner to stake first, which depends on nobody being faster.

### N-02. A payment can be sandwiched in one block

Whoever staked just before a payment shared it in full, and could claim and ask for the tokens back in the same block. With 100 tokens staked for 60 days by one user, another that staked 9,900 just before a payment of 10 ETH took 9.9 ETH. Launch fees were the easiest target: they pile up in the LaunchPad and arrive all together, in a transaction of the owner that anyone can see coming.

### The fix for both

All the ETH that arrives is shared out second by second over 7 days (`REWARDS_DURATION`), among those staking at each moment. To earn from a payment one has to stay while it is paid.

- With nobody staking the clock stops. Nothing is lost, and the first to stake only earns alone until others join.
- A payment that arrives while another is being paid is added to it, and the time left becomes the average of the two, weighted by amount. Restarting the 7 days each time would let anyone delay the rewards by sending 1 wei over and over.
- Stakes are no longer refused while the marketplace cannot pay (`FeesNotCollected`). Staking from inside a sale takes nothing.

## What stays as it is

- **Fees nobody has collected yet are shared with newcomers.** The 7 days start when the fees reach the contract, not when the sale happens. Every stake, unstake and claim collects, and anyone can call `collectFees()`. If there is little activity, call it often.
- **A large stake takes a large part while it stays.** That is how staking works. It no longer works without staying.
- **Launch fees need the owner.** `LaunchPad.withdrawFees` only obeys its owner, who has to send them to this contract.
- **The marketplace cannot be changed.** With a new Core or Bids, deploy a new staking contract. The tokens and the rewards of the old one can still be taken out.
- **The owner can raise the minimum stake** without limit, which stops new stakes. It cannot touch those already made, nor the rewards.
- **A contract that cannot receive ETH cannot claim.** It can still take its tokens out.

## How the contract was checked

`test/Staking.t.sol` has one or more tests per finding, with the fees of real sales, accepted bids and launches. Properties that hold after any mix of operations: the tokens held are exactly those staked or waiting, the ETH held always covers what is owed, and no ETH is left without an owner.

[StakingApp](https://github.com/Carl0xFabCol/StakingApp/blob/main/AUDIT.md) has more: longer runs of the same properties, full coverage, Slither, and 20 errors introduced on purpose to check that its tests notice.

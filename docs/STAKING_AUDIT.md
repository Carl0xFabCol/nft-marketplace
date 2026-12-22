# Audit of StakingApp

What was reviewed: `src/Staking.sol` and `src/StakingToken.sol` of [StakingApp](https://github.com/Carl0xFabCol/StakingApp) at commit `caf8701`, on 2026-12-22, before making it the staking contract of Hypermarket. This is an internal review by an AI assistant, not a third-party audit.

**Result:** the original must not be deployed. It loses part of the rewards (S-01), and as fee receiver of the marketplace it would lock every fee (S-02). `packages/contracts/foundry/src/Staking.sol` keeps its design and its functions and fixes all the findings.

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

S-01 to S-07 were each reproduced with a test against the original, whose own 13 tests all pass.

### S-01. A stake that leaves keeps taking its share

`requestWithdraw` lowers the balance of the user but not `totalStaked`. Rewards are divided by `totalStaked`, so the part of a stake that left goes to nobody and stays in the contract forever.

It can be done on purpose. A wallet that stakes 10,000 tokens, leaves, and repeats it ten times gets all its tokens back. After that, a payout of 10 ETH gives the only real staker 0.01 ETH.

**Fix:** `requestWithdraw` lowers `totalStaked` too.

### S-02. The fees of the marketplace cannot arrive

MarketplaceCore and MarketplaceBids do not send fees. They note them in `pendingWithdrawals`, and only the receiver itself can pull them with `withdraw()`. The original never calls it. It would not help either: `receive()` only accepts ETH from the owner, so the payment would fail.

**Fix:** `collectFees()` pulls from both and anyone can call it. Staking, leaving and claiming do it first. `receive()` accepts ETH from anyone and shares it out.

### S-03. With nobody staking, rewards are rejected

`receive()` divides by `totalStaked`, which is zero.

**Fix:** the ETH waits in `undistributed` and goes to those who stake next.

### S-04. The owner can trap every stake

`changeLockDuration` has no limit. With a large enough value, `block.timestamp + lockDuration` overflows and nobody can request a withdrawal any more.

**Fix:** between 1 and 30 days, and only for new requests.

### S-05. A new request locks tokens that had finished waiting

All the requests of a user share one date. Asking for 1 token more after the 7 days locks the 90 that were ready for another 7.

**Fix:** a new request first sends the tokens that are ready. Those still waiting do start again with the new ones, and the app says so.

### S-06. Token transfers are not checked

With a token that returns `false` instead of reverting, `stake` gives a stake for free. MARKET reverts, so it was not affected.

**Fix:** `SafeERC20`.

### S-07. Staking right before a payout takes most of it

Rewards go to whoever is staking at that moment. Fees pile up until somebody collects them, so a large stake made just before could take what the others had earned over weeks.

**Fix:** fees that are waiting are shared out before a new stake counts. If they cannot be, as when staking from inside a purchase while Core is locked, the stake is refused. The wait cannot be set below 1 day.

### S-08. Smaller points

`admin` was never used and `ChangeStakingPeriod` never emitted. Parameters changed without an event. Rounding leftovers were lost. Ownership moved in one step. The pragma was open and the SPDX line misspelled. All fixed. `StakingToken.mint` is open to anyone, which is fine for its tests; Hypermarket stakes MARKET, whose supply is fixed.

## What stays as it is

- **The first to stake gets what was waiting.** If fees arrive while nobody stakes, the next staker takes them all. The owner should stake before routing the fees here.
- **A single sale can still be anticipated.** Whoever stakes before it shares its fee, at the cost of 7 days of waiting to get the tokens back.
- **Launch fees need the owner.** `LaunchPad.withdrawFees` only obeys its owner, who has to send them to this contract.
- **The owner can raise the minimum stake.** It only affects new stakes.
- **A contract that cannot receive ETH cannot claim.** It can still take its tokens out.

## How the new contract was checked

`test/Staking.t.sol`: 24 tests, with one or more per finding and the fees of real sales, accepted bids and launches. Two properties hold after any mix of operations (1,500 runs of 120 calls): the tokens held are exactly those staked or waiting, and the ETH held always covers what is owed. The second one caught a rounding error of 1 wei in the first version of the fix for S-03. Every line and branch is covered.

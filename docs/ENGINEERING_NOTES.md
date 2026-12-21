# Engineering notes

How this marketplace went from "works on my testnet" to "the DB matches the chain, provably", and the lessons along the way. This is a summary. The raw audit, status logs and database runbooks were internal working documents and are not part of the public tree.

Status: testnet only. The contracts have **not** had a third-party audit (see [`SECURITY.md`](../SECURITY.md)).

## 1. Start with an integration audit, not a rewrite

The system has four moving parts that have to agree: Solidity contracts, a viem-based indexer, a Supabase/Postgres schema and a Next.js frontend. Most of the defects were not inside any single part. They were in the **seams**:
- events the indexer listened for that the contracts no longer emitted;
- function arities the frontend called that no longer existed;
- token identities that collided across chains;
- prices that lost precision in a `Number()`.

So the first deliverable was an integration audit that read the code from every side of each seam and listed concrete, testable defects. That turned into a phased plan:

| Phase | Theme |
|---|---|
| 0 | Safety net: CI, generators, integration checks, failing tests that encode each defect |
| 1 | Recover work lost on unmerged branches |
| 2 | Database migrations (chain-scoped identity, authorization at the DB boundary) |
| 3 | Indexer correctness (cursor, idempotency, exact wei, reorg detection) |
| 4 | Frontend on generated ABIs and addresses, exact quotes |
| 5 | End-to-end rehearsal on a throwaway Anvil chain |
| 6–7 | Deployment (done on Sepolia), operations, scheduled reconciliation (open) |

Rules that held throughout:
- one phase at a time;
- one commit per task;
- typecheck and tests before every commit;
- when the audit and the code disagreed, the code won and the discrepancy was written down.

**Lesson:** write each finding as a test that fails first. A defect list rots, but a red test keeps pointing at the problem until someone fixes it.

## 2. Generators with CI gates instead of hand-pasted ABIs and addresses

Hand-pasted ABIs and address constants were the largest source of drift.

- **ABIs.** `packages/contracts/scripts/generate-abis.ts` writes `src/abis/*.generated.ts` from the Foundry artifacts. The header stamps the solc version and a keccak256 over LF-normalized sources. CI runs `generate:abis:check`, so a committed ABI that is not byte-identical to a fresh regeneration fails the build.
- **Addresses.** `generate-addresses.ts` accepts only a deployment record that `VerifyDeployment` has promoted to `verified` by reading real on-chain state. It enforces ten rejection rules, including "the deployed creation-code hash equals the repository's build". There is a negative test suite against a mocked RPC.
- **Integration checks.** `pnpm validate:integration` checks contract events against the indexer config and handlers, `CHAIN_ID` handling, and frontend call shapes against the ABI (a guard ensures every `functionName:` in the web app is covered). It is a blocking CI job.

**Lesson:** line endings are part of your bytecode. Solidity metadata hashes the source, so a CRLF checkout produces a different creation-code hash than an LF one. This repository pins `*.sol` to LF in `.gitattributes`.

## 3. Chain-scoped identity everywhere

The app supports more than one chain (Sepolia, Elysium testnet). A collection address plus a token id is not unique across chains, so listings, bids, collections, activity and indexer state now all carry `chain_id`:
- in their unique constraints;
- in every RPC and query filter;
- in the frontend's reads.

The web data layer is tested with a decoy row on another chain that has the same collection address and token id. The UI must never show the decoy's owner or listing.

**Lesson:** add the chain to the identity before you have a second chain's data, not after.

## 4. Exact-wei math end to end

Prices are `uint256` wei. Anywhere a price passes through a JavaScript `number`, it is silently rounded above 2^53.

- The indexer carries wei as `bigint` and writes it only as an exact decimal string into `numeric(78,0)` columns.
- A source guard test fails if `Number(price|amount|volume|wei)` or `/ 1e18` reappears in handlers or repositories.
- Round-trip tests use values such as `1234567890123456789n`, `1` and `3` wei. The tiny values catch fee and royalty rounding (`fee + royalty` must never exceed `price`).
- Reads select `numeric` columns as text where precision matters.
- Bid acceptance uses on-chain quote functions and passes `minPrice` and `minSellerProceeds` bounds. If the fee or royalty changes between quote and transaction, the transaction reverts instead of underpaying the seller.

## 5. An idempotent indexer with a safe cursor

- **Confirmation lag.** Only blocks at or below `head − CONFIRMATIONS` are indexed.
- **The cursor never skips a failure.** If an event fails, the run stops at that block and the cursor holds before it. The next run retries. The cursor is monotonic.
- **Idempotent writes.** Every write has a unique on-chain identity: `(tx_hash, log_index)` for activity rows and `(chain_id, tx_hash, log_index)` for bid rows. Inserts are `ON CONFLICT DO NOTHING`. Derived counters (volume, sales) are only incremented when the activity row was freshly inserted. Replaying a whole range over existing rows changes nothing, and replay tests prove it.
- **One source of truth for volume.** Only the `Sale` event feeds collection volume. Previously bid-acceptance handlers double-counted it.
- **Reorg detection.** Each checkpoint stores the block hash. If the canonical hash at the cursor changes, the indexer halts loudly and writes nothing until an operator rewinds. Automatic rollback is deliberately not implemented; see [`REORG_ROLLBACK_DESIGN.md`](REORG_ROLLBACK_DESIGN.md) for why.
- **Deployment seeding.** `prepare-deployment` seeds the cursor at `deployBlock − 1` from the verified record. It refuses to lower an existing cursor without `--force`.

## 6. Anvil end-to-end rehearsal with exact reconciliation

Unit tests with mocks prove each part. They do not prove the parts agree. [`PHASE5_REHEARSAL.md`](PHASE5_REHEARSAL.md) describes a single scripted run, `scripts/rehearsal`, that executes the real pipeline on a throwaway local chain:
- the real Foundry deploy, configure and verify scripts;
- the address generator;
- the real indexer process;
- a local Supabase stack built from the migrations;
- on-chain scenarios for listings, batch buys, token bids, collection bids, royalties, pause and withdrawals;
- indexer robustness: forks, `SIGKILL` mid-range, revoked DB privileges, full wipe and reindex;
- the web data layer.

It ends with an exact DB-vs-chain reconciliation:

> 203 marketplace/transfer events indexed ↔ **203** activity rows, one-to-one per type; 0 mismatches across collections, listings, bids and NFTs. Every accepted bid credited seller, fee receiver and royalty receiver exactly what the web quote showed, to the wei.

Isolation is enforced in code, not by convention:
- only Anvil's published test keys are used;
- no `.env` is read;
- every child process gets an allowlisted environment;
- every URL must be loopback;
- a guard test fails if the local chain id ever leaks into production config.

**Lessons from the rehearsal itself:**
- It found a real deploy-tooling bug that no unit test could find. `forge script --broadcast` sets the gas limit at about 1.3× simulated usage, which falls below a bounded-staticcall gas floor in the contract, so registration reverts on-chain after a successful simulation. Fix: `--gas-estimate-multiplier 200`.
- A test that cannot fail is not a test. The first reorg scenario re-mined byte-identical empty blocks, so "the reorg" didn't change any hash. The check correctly failed, and the harness was fixed. The check itself was never weakened.

## 7. What is deliberately not done

- No third-party audit of the contracts.
- No mainnet deployment. The contracts are live and verified on Sepolia only, and the DB-vs-chain reconciliation is not scheduled yet.
- No automatic reorg rollback (detection and halt only).
- The rehearsal is not a CI job yet. Its schema now builds from the committed `supabase/migrations`.

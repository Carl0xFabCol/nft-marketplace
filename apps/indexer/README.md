# @marketplace/indexer

Polls contract events with viem and keeps the Supabase read model in sync with the chain. One process indexes one chain, selected by `CHAIN_ID`.

## How it works

```
IndexerOrchestrator (poll loop, chunks, checkpoints)
  ├─ ProviderPool        RPC providers with fallback
  ├─ BatchEventFetcher   eth_getLogs per chunk
  └─ HandlerRegistry     one handler per event → repositories → Supabase
```

| Path | What |
|---|---|
| `src/index.ts` | Entry point and wiring |
| `src/config` | Environment loader, contracts and events to index |
| `src/providers` | RPC provider layer |
| `src/fetchers` | Event and metadata fetching |
| `src/handlers` | Core, Bids, LaunchPad, Seaport and ERC-721 Transfer handlers |
| `src/persistence` | Repositories (database access) |
| `src/deployment` | Cursor seeding for a verified deployment |
| `src/scripts` | Command-line tools (below) |

**Cursor semantics.** Each run indexes up to `head - CONFIRMATIONS`, in `BATCH_SIZE` chunks. Every chunk is fetched, processed and checkpointed before the next, so a backfill keeps its progress. If a handler throws at block B, the run stops there, the cursor is saved as B - 1, and the next run retries from B. A failing event halts progress loudly; it is never skipped. Cursors only move forward.

**Reorgs.** Each checkpoint stores the block hash. If the hash at the cursor changes, the indexer logs `REORG_DETECTED` and writes nothing until an operator rewinds it. See [REORG_ROLLBACK_DESIGN.md](../../docs/REORG_ROLLBACK_DESIGN.md).

## Seaport chains (Elysium mainnet)

On a chain listed in `SEAPORT_CHAINS` (`@marketplace/shared`) the indexer
watches Seaport 1.6 instead of (or next to) the legacy Core/Bids contracts.
Elysium mainnet (`CHAIN_ID=99901`) has only Seaport.

- `OrderFulfilled` → `seaport_record_fulfillment`: SALE activity, collection
  stats and filled units, only for orders in `seaport_orders`. Seaport is
  shared with OpenSea and others; their fills are ignored.
- `OrderCancelled` → `seaport_record_cancel`; `CounterIncremented` →
  `seaport_record_counter` (cancels every older order of that wallet).
- ERC-721 `Transfer` of a registered collection → `seaport_record_transfer`:
  listings by a wallet that no longer owns the token become `invalid`, and
  come back if the token returns.
- Every 5 minutes `seaport_expire_orders` marks past orders `expired`.

All writes are replay-safe, so the usual cursor/retry rules apply. Settings
for the public RPC (`https://rpc.elysium.kinetiq.xyz`): `BATCH_SIZE=2000` or
lower (its `eth_getLogs` range limit), and a free Alchemy/Chainstack endpoint
as `FALLBACK_RPC_URL`. Start the cursor at the block where Hypermarket opens
(`prepare-deployment`), not at Seaport's deployment: earlier orders are not ours.

## Run it

1. Apply the schema in `supabase/migrations` to a Supabase project (see the [root README](../../README.md#running-locally)).
2. Copy `.env.example` to `.env` and fill it in.
3. Seed the cursor from the verified deployment record, with the indexer stopped:
   ```bash
   pnpm --filter @marketplace/indexer prepare-deployment -- --network sepolia
   ```
4. Start it from the repository root: `pnpm dev:indexer`.

Hosting is described in [docs/DEPLOY.md](../../docs/DEPLOY.md).

## Configuration

| Variable                | Required | Default | Description                             |
| ----------------------- | -------- | ------- | --------------------------------------- |
| `CHAIN_ID`              | ✅       | -       | Chain to index: 11155111 Sepolia, 99801 Elysium testnet, 99901 Elysium mainnet; no default |
| `FAST_RPC_URL`          | ✅       | -       | Primary RPC endpoint                    |
| `ARCHIVE_RPC_URL`       | ❌       | -       | Archive node for historical data        |
| `FALLBACK_RPC_URL`      | ❌       | -       | Backup RPC endpoint                     |
| `BATCH_SIZE`            | ❌       | 5000    | Blocks per chunk; each chunk is checkpointed (positive integer) |
| `MAX_PARALLEL_REQUESTS` | ❌       | 3       | Concurrent contract fetches             |
| `POLLING_INTERVAL_MS`   | ❌       | 15000   | Time between polls (ms)                 |
| `CONFIRMATIONS`         | ❌       | 12      | Blocks behind head not yet indexed (reorg margin; non-negative integer) |
| `MAX_RETRY_ATTEMPTS`    | ❌       | 3       | Retry attempts per RPC call             |
| `LOG_LEVEL`             | ❌       | info    | Log level (trace/debug/info/warn/error) |

`.env.example` documents every variable. `BATCH_SIZE` must fit the RPC provider's `eth_getLogs` limit, or every fetch fails.

## Scripts

Run with `pnpm --filter @marketplace/indexer <script>`.

| Script | What |
|---|---|
| `dev` / `start` | Run the indexer with tsx (there is no build step) |
| `prepare-deployment` | Seed the cursors for a verified deployment |
| `diagnose` | Check RPC connectivity and event names |
| `backfill` | Rebuild `nfts` rows from on-chain Transfer logs |
| `backfill:image-urls` | Refetch metadata for NFTs without an `image_url` |
| `test`, `typecheck` | Unit tests and type check |
| `test:localdb` | Repository tests against a local Supabase stack |

## Adding a contract

1. Add its address, ABI and events in `src/config/contracts.config.ts`.
2. Write a handler per event in `src/handlers`. Handlers are stateless, write through repositories, and must be safe to replay.
3. Register the handlers in `src/index.ts`.
4. Run `pnpm validate:integration`, which checks events against the ABI and the handlers.

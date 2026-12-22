# NFT Marketplace

[![CI](https://github.com/Carl0xFabCol/nft-marketplace/actions/workflows/ci.yml/badge.svg)](https://github.com/Carl0xFabCol/nft-marketplace/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)
![Solidity 0.8.24](https://img.shields.io/badge/Solidity-0.8.24-363636)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)

An NFT marketplace monorepo:
- Solidity contracts: Core + Bids + Router, plus a LaunchPad;
- a viem-based event indexer;
- a Supabase/Postgres read model;
- a Next.js 16 frontend.

It is built as a portfolio project with the focus on **correctness across the seams**: the database provably matches the chain.

> **Status: testnet only. The contracts are not third-party audited.** See [SECURITY.md](SECURITY.md).

## What it does

- List, batch-list, update, cancel and buy NFTs (single and batch).
- Token bids and collection bids (with quantity). Acceptance uses on-chain quotes with slippage bounds, so a fee or royalty change can never underpay the seller.
- ERC-2981 royalties with per-collection fallback and override.
- LaunchPad for deploying new collections.
- Swaps and liquidity in Uniswap v4 pools, from the app's own interface: best route, new pools, price ranges, fees to collect.
- Staking of MARKET, the protocol token, which pays the fees of the marketplace in ETH ([review of the contract](docs/STAKING_AUDIT.md)).
- Reads come from an indexed Postgres model (fast); writes go straight to the contracts.

## Architecture

```mermaid
flowchart LR
    subgraph Chain["EVM chain (Sepolia / Elysium)"]
        Router["Marketplace (router)"]
        Core["MarketplaceCore<br/>listings, sales"]
        Bids["MarketplaceBids<br/>token & collection bids"]
        LP["LaunchPad"]
        Router --> Core
        Router --> Bids
    end

    subgraph Indexer["apps/indexer"]
        Poll["poll logs<br/>head − CONFIRMATIONS"]
        Handlers["idempotent handlers<br/>exact wei"]
        Cursor["cursor + block hash<br/>(reorg detection)"]
        Poll --> Handlers --> Cursor
    end

    DB[("Supabase / Postgres<br/>chain-scoped read model")]

    subgraph Web["apps/web (Next.js)"]
        UI["UI + wagmi/viem"]
        Svc["services (RLS-aware reads)"]
    end

    Gen["packages/contracts<br/>generated ABIs + verified addresses"]

    Chain -- events --> Poll
    Handlers --> DB
    DB --> Svc --> UI
    UI -- transactions --> Router
    Gen -. ABIs/addresses .-> Indexer
    Gen -. ABIs/addresses .-> Web
```

| Path | What |
|---|---|
| `packages/contracts/foundry` | Solidity sources, Foundry tests (unit, invariant, integration), deploy/verify scripts |
| `packages/contracts` | Generated ABIs and addresses, the generators and their CI `--check` modes |
| `packages/database` | Supabase client, type generator, pgTAP/RLS tests (migrations live in `supabase/`) |
| `packages/seaport` | Seaport 1.6 order building, signing, validation and fulfillment |
| `packages/shared` | Domain types and constants shared by indexer and web |
| `packages/config` | Shared tsconfig presets |
| `apps/indexer` | Event indexer (single chain per process) |
| `apps/web` | Next.js 16 App Router frontend |
| `scripts/rehearsal` | End-to-end rehearsal on a throwaway Anvil chain with exact DB-vs-chain reconciliation |

## Deployments

Sepolia (chain 11155111) is the product chain. Every contract is source-verified on Etherscan. The app reads these addresses from code generated from the verified deployment record ([`deployments/sepolia.json`](packages/contracts/foundry/deployments/sepolia.json) → `packages/contracts/src/addresses.generated.ts`); nothing is hand-pasted.

| Contract | Address |
|---|---|
| Marketplace (router) | [`0xaF210f56B16da51f9cb20Cd038b68a59b3A9a783`](https://sepolia.etherscan.io/address/0xaF210f56B16da51f9cb20Cd038b68a59b3A9a783#code) |
| MarketplaceCore | [`0x2E8c5Ea75b883dB59483B20Ef8Ff1866f7B785b9`](https://sepolia.etherscan.io/address/0x2E8c5Ea75b883dB59483B20Ef8Ff1866f7B785b9#code) |
| MarketplaceBids | [`0x85fD69fdF97808826B9D02c88e798eAF331d42BB`](https://sepolia.etherscan.io/address/0x85fD69fdF97808826B9D02c88e798eAF331d42BB#code) |
| LaunchPad | [`0x8b6936470Fed86dc4B012767b7D2549F703c8588`](https://sepolia.etherscan.io/address/0x8b6936470Fed86dc4B012767b7D2549F703c8588#code) |
| Demo collection (free mint, 4,600 supply) | [`0x90C940286c81626d0e10c54AE918D207940523b2`](https://sepolia.etherscan.io/address/0x90C940286c81626d0e10c54AE918D207940523b2#code) |
| Faucet (0.1 ETH per wallet per week; anyone can refill it) | [`0x6c619a2124d5e36Fc878c37649617d75E00B4019`](https://sepolia.etherscan.io/address/0x6c619a2124d5e36Fc878c37649617d75E00B4019#code) |

Hosting (Vercel for the web, Railway for the indexer, Supabase for the database) is described in [docs/DEPLOY.md](docs/DEPLOY.md).

## Technical decisions

These are summarized here. The full story is in [docs/ENGINEERING_NOTES.md](docs/ENGINEERING_NOTES.md).

- **Generated, gated ABIs and addresses.** Nothing is hand-pasted. CI fails if the committed ABIs are not byte-identical to a fresh regeneration. Addresses come only from records verified against on-chain state, with creation-code hashes matching the repo's build.
- **Chain-scoped identity.** `chain_id` is part of every listing, bid, collection, activity and cursor identity. The same contract address on two chains never collides.
- **Exact-wei math.** Wei stays `bigint` and is stored as `numeric(78,0)`. A guard test forbids `Number(price)` in the indexer.
- **Idempotent indexer, safe cursor.** It uses a confirmation lag and unique on-chain event identities. The cursor never advances past a failed event. Replaying a range is a no-op. A reorg below the cursor halts the indexer loudly (see [docs/REORG_ROLLBACK_DESIGN.md](docs/REORG_ROLLBACK_DESIGN.md)).
- **Authorization at the database boundary.** Writes that need elevated rights go through server-side code or RLS-checked RPCs, never the browser's anon key.
- **End-to-end rehearsal.** The real deploy scripts, real indexer process and real web services run on Anvil and a local Supabase stack. The run ends with 203 indexed events = 203 activity rows and 0 mismatches (see [docs/PHASE5_REHEARSAL.md](docs/PHASE5_REHEARSAL.md)).

## Running locally

Prerequisites:
- Node.js 22
- pnpm 9
- [Foundry](https://book.getfoundry.sh/) v1.5.1
- Docker and the Supabase CLI v2 (tested with 2.119.0), for local database work

```bash
git clone https://github.com/Carl0xFabCol/nft-marketplace.git
cd nft-marketplace
pnpm install --frozen-lockfile
```

**Tests and checks (no secrets, no network).** CI runs these, plus a database job and non-blocking fork tests of Seaport and Uniswap:

```bash
pnpm turbo run typecheck
pnpm turbo run test
pnpm validate:integration --chain-id 11155111
pnpm validate:integration --chain-id 99801
cd packages/contracts/foundry && forge build && forge test
pnpm --filter @marketplace/contracts generate:abis:check
```

**Environment.** Copy the examples and fill in your own values. Each one has names and comments only:

| File | Used by |
|---|---|
| `apps/web/.env.example` → `apps/web/.env.local` | Next.js app (Supabase URL + anon key, server-only service key) |
| `apps/indexer/.env.example` → `apps/indexer/.env` | Indexer (`CHAIN_ID`, RPC URLs, Supabase service key) |
| `packages/contracts/foundry/.env.example` → `.env` | Foundry deploy scripts (deployer key; testnet only) |

**Database.** The schema is the Supabase CLI project in `supabase/`. `supabase/migrations` holds a sanitized, schema-only baseline (`00000000000000_baseline.sql`) followed by the incremental migrations. Locally, from the repository root (Docker running):

```bash
supabase start      # applies supabase/migrations on the first start
supabase db reset   # rebuild the local database from scratch at any time
SEC01_TEST_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  pnpm --filter @marketplace/database test:rls -- --workdir ../..        # pgTAP suites
pnpm --filter @marketplace/database gen:types:local -- --workdir ../.. --check
```

For a hosted project, `supabase link --project-ref <ref>` and then `supabase db push` apply the same files. No seed is needed: the indexer's `prepare-deployment` writes its start block.

**Run the apps.** You need a Supabase project (local or hosted) with the schema applied.

```bash
pnpm dev:web       # http://localhost:3000
pnpm dev:indexer   # one chain per process, selected by CHAIN_ID
```

Notes:
- The baseline is proven equal to the reviewed schema: after all migrations, `packages/database/scripts/rehearsal/catalog_fingerprint.sql` must print exactly `catalog_fingerprint.after_phase3b.txt`. Keep its bytes as they are (`.gitattributes` marks it `-text`).
- The end-to-end rehearsal builds its database from the same files. See [docs/PHASE5_REHEARSAL.md](docs/PHASE5_REHEARSAL.md).
- The indexer ships as a container image: `apps/indexer/Dockerfile` runs it with `tsx`. Build it from the repository root: `docker build -f apps/indexer/Dockerfile .`

## Contributing and security

Issues and PRs are welcome; CI must be green. Report security problems privately: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

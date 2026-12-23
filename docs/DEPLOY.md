# Deploying the live demo (Sepolia)

The live demo has three hosted parts:

| Part | Host | Config in the repo |
|---|---|---|
| Web (`apps/web`) | Vercel | none needed (settings below) |
| Indexer (`apps/indexer`) | Railway | [`railway.json`](../railway.json) → [`apps/indexer/Dockerfile`](../apps/indexer/Dockerfile) |
| Database | Supabase (hosted) | [`supabase/migrations`](../supabase/migrations) |

The contracts are already deployed and verified (see the README). No secret is committed. Every value below is set in the host's dashboard.

## 1. Web on Vercel

1. **Add New → Project**, then import `Carl0xFabCol/nft-marketplace`.
2. Settings:
   - **Root Directory:** `apps/web`. Leave "Include files outside the root directory" **on**, because the app imports the workspace packages.
   - **Framework preset:** Next.js. Keep the default build command (`next build`) and output.
   - **Install command:** default. Vercel detects pnpm 9 from the root `pnpm-lock.yaml` and `packageManager`.
   - **Node.js version:** 22.x.
   - **Function region** (Settings → Functions): the one closest to the Supabase project. Each page makes 2-3 rounds of queries, so an ocean in between costs about 100 ms per round.
3. Environment variables (Production and Preview). The build validates them (`apps/web/lib/env.ts`), so a missing variable fails the build rather than the running site.

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the `anon` key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the `service_role` key (server-only; never prefix it with `NEXT_PUBLIC_`) |
   | `RPC_URL` | a Sepolia RPC for the reads of the server: the footer, swap and pools, e.g. `https://sepolia.gateway.tenderly.co` (optional; defaults to the public ones) |
   | `NEXT_PUBLIC_PINATA_GATEWAY`, `NEXT_PUBLIC_PINATA_GATEWAY_KEY` | optional; a dedicated IPFS gateway. The image optimizer reads from it, so set them before the build |

4. Deploy. Then check:
   ```bash
   curl -s https://<your-app>.vercel.app/api/indexer-status
   # {"chainId":11155111,"indexedBlock":"…","headBlock":"…","checkedAt":…}
   ```

Wallet login works on any domain without extra config: `/api/auth/login` compares the request `Origin` with the forwarded host.

## 2. Indexer on Railway

**Run only one indexer per database.** Stop any local `pnpm dev:indexer` that points at the same Supabase project before starting the hosted one. `railway.json` pins `numReplicas: 1`.

1. **New Project → Deploy from GitHub repo**, then pick `nft-marketplace`. Railway reads `railway.json` at the repo root:
   - it builds `apps/indexer/Dockerfile` from the repo root;
   - it restarts on failure;
   - it redeploys only when the indexer or its workspace packages change.
2. It is a background worker: do **not** generate a public domain, because it listens on no port.
3. Variables (Service → Variables):

   | Variable | Value |
   |---|---|
   | `CHAIN_ID` | `11155111` |
   | `FAST_RPC_URL` | your primary Sepolia RPC (keep the key out of logs and commits) |
   | `FALLBACK_RPC_URL` | `https://ethereum-sepolia-rpc.publicnode.com` |
   | `SUPABASE_URL` | the same project URL as the web |
   | `SUPABASE_SERVICE_ROLE_KEY` | the `service_role` key |
   | `BATCH_SIZE` | `2000` (it must fit the RPC's `eth_getLogs` range limit) |
   | `CONFIRMATIONS` | `3` (about 40 s of latency; a reorg deeper than 3 blocks halts the indexer, with no automatic rollback) |
   | `POLLING_INTERVAL_MS` | `5000` |
   | `LOG_LEVEL` | `info` |
   | `NODE_ENV` | `production` |

   [`apps/indexer/.env.example`](../apps/indexer/.env.example) documents every variable.
4. Deploy, then read the logs. The indexer resumes from `indexer_state.last_block` (already seeded for Sepolia) and polls the head. The site footer should read **INDEXER: SYNCED** within a minute.

## 3. Keep-alive and monitoring

The free Supabase tier pauses after about a week of inactivity. [`.github/workflows/live-status.yml`](../.github/workflows/live-status.yml) calls `/api/indexer-status` once a day. That keeps the database awake, and the run **fails** if the indexer is more than 150 blocks behind.

To turn it on, set the repository variable **`LIVE_URL`** (Settings → Secrets and variables → Actions → Variables), e.g. `https://<your-app>.vercel.app`. Until it is set, the job skips.

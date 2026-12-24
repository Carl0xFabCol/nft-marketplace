# @marketplace/web — Next.js Marketplace Frontend

The user-facing marketplace. Reads marketplace data from Supabase (populated by `apps/indexer`) for fast reads, and writes to smart contracts via wagmi/viem. Built with Next.js 16 App Router.

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Web3**: Wagmi, Viem, React Query
- **Database**: Supabase (PostgreSQL + Realtime)
- **Styling**: Tailwind CSS
- **Language**: TypeScript
- **Auth**: wallet signature login (`/api/auth/nonce`, `/api/auth/login`) backed by a Supabase session

## Routes

| Route | Description |
|-------|-------------|
| `/` | Landing page and featured collections |
| `/explore` | Market overview, top collections by volume |
| `/collections` | Collections listing |
| `/collection/[colAddress]` | Collection detail |
| `/collection/[colAddress]/[tokenId]` | NFT detail |
| `/user/[userAddress]` | User profile / dashboard |
| `/launchpad` | Mint, deploy or register a collection |
| `/swap` | Swaps through the best route of Uniswap v4 pools, with the most traded tokens and the latest swaps |
| `/pools` | The v4 pools under each of their tokens, and the positions of the wallet |
| `/pools/new` | Open a position, and create the pool if there is none |
| `/pools/[poolId]` | One pool: its price over time, its liquidity at each price, deposits with their estimated APR, and swaps |
| `/staking` | Stake MARKET and claim the fees of the marketplace |
| `/airdrop` | A daily claim of MARKET |
| `/faucet` | Testnet ETH faucet |
| `/demo-metadata/[id]` | Self-hosted ERC-721 metadata for the demo collection |

## Key files

- `app/layout.tsx` — root layout: only what the landing and the app share
- `app/(landing)/`, `app/(app)/` — the landing, without wallet code, and every other page
- `components/AppShell.tsx` — Wagmi, QueryClient and Auth providers, header and footer of the app
- `components/landscapeScene.ts` — the landscape of the landing (WebGL2); `data-z` in `app/(landing)/page.tsx` says where its camera stands
- `components/AppBackdrop.tsx`, `components/smoke.ts` — the façade and the smoke behind the pages of the app, which must not paint a background of their own
- `components/ui/Emblem.tsx` — the coin of each token; its color is there and its logo in `public/coins/` (from cryptocurrency-icons, CC0, and web3icons, MIT). A token off the list only gets its initial
- `hooks/` — contract reads/writes and realtime subscriptions
- `services/` — Supabase data-fetching layer
- `actions/listings/` — server actions for optimistic listing creation
- `lib/supabase/` — Supabase client factory (browser/server/admin)
- `lib/uniswap/` — Uniswap v4 with viem only: pools, routes, positions and the arithmetic of ticks. The official SDKs would double the JavaScript of these pages
- `services/trades.service.ts` — the swaps of the last week, which every volume, APR and chart comes from. No public node gives a whole week, so each stretch of 1,000 blocks is kept in the Next.js data cache as it goes by, and the missing ones are filled in three at a time
- `app/bays.css`, `app/swap.css`, `app/pools.css` — styles of swap, pools, staking and airdrop, imported by those pages

## Performance rules

- `/`, `/explore` and `/launchpad` are prerendered (`revalidate`). They read through `lib/supabase/public.ts`; reading cookies there would make them dynamic again.
- The server renders those pages again only after serving the stored version, which on a quiet day can be hours old. `RefreshWhenOld` brings the new one into Explore and Launchpad. Do not set `expireTime` for this: the visitor would wait for the database, and get an empty error page if it is down.
- Nothing under `app/layout.tsx` or `app/not-found.tsx` may import wallet code directly: Next.js sends both with every route.
- No context above a page may change on load, as those of theme libraries do. If the code of the page is still on its way, React drops the page on screen and shows a skeleton or nothing until it arrives. The login is a store for this reason (`AuthProvider.tsx`).
- Read the wallet with `hooks/useWallet.ts`, not with the hooks of wagmi. It can reconnect before the page hydrates, and then the first render would not match the HTML.
- Read the chain with `hooks/useChainReader.ts`, not with `usePublicClient` of wagmi, which adds 60 KB to each page. The linter enforces it.
- Get the browser client of Supabase with `loadSupabase()` (`lib/supabase/browser.ts`), never with a static import of `lib/supabase/client.ts`: it is 70 KB that most visits do not need.
- NFT pictures go through the image optimizer (`IpfsImage.tsx`), and straight from the gateway if it fails.
- Use `HoverLink` in menus and lists. A plain `Link` prefetches everything on screen.
- Dialogs are loaded with `next/dynamic` when they open, inside `Presence` for the closing animation. With `origin`, a dialog turns out of its button like a card (`components/ui/useTurn.ts`).
- Pictures in `public/` are cached for a week. Give a changed picture a new name.

## Environment variables (`apps/web/.env.local`)

See [`.env.example`](.env.example) for the optional ones.

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Public anon key for browser client |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Admin key for server-side operations |

## Scripts

- `pnpm dev` — dev server
- `pnpm build` — production build
- `pnpm start` — start production server
- `pnpm lint` — ESLint
- `pnpm typecheck` — TypeScript check
- `SEPOLIA_RPC_URL=… pnpm test:fork` — swaps and positions against the real Uniswap v4, on an Anvil fork (needs Foundry)

Supabase types (`lib/supabase/types.ts`) are generated by `pnpm --filter @marketplace/database gen:types:local`.

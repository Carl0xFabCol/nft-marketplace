# @marketplace/seaport

Builds, hashes, signs, validates and fills [Seaport 1.6](https://github.com/ProjectOpenSea/seaport) orders for Hypermarket. It uses viem only; no ethers and no `seaport-js`.

| File | What |
|---|---|
| `src/build.ts` | `buildListing`, `buildTokenOffer`, `buildCollectionOffer` (WHYPE, partially fillable for quantity > 1) |
| `src/fees.ts` | Exact-wei split: configurable fee in bps (rounded down), optional royalty, seller gets the rest |
| `src/eip712.ts` | Seaport EIP-712 domain/types, `orderHash` (= on-chain `getOrderHash`), `orderTypedData` for wallets |
| `src/validate.ts` | Server checks before storing an order: shape, currency, fee ≥ the fee in force, signature (EOA, or EIP-1271 with a client) |
| `src/fulfill.ts` | Call objects for `fulfillOrder`, `fulfillAdvancedOrder` (collection offers), `cancel`, `incrementCounter` |

Chain addresses (Seaport, WHYPE) come from `@marketplace/shared` (`seaport.ts`).

```bash
pnpm --filter @marketplace/seaport test        # unit tests, offline
# Fork tests: real Seaport on an Anvil fork of Elysium mainnet.
# Needs anvil on PATH and `forge build` in packages/contracts/foundry (MockNFT artifact).
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz pnpm --filter @marketplace/seaport test:fork
```

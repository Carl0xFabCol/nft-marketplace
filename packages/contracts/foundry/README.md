# Marketplace contracts

Solidity 0.8.24, Foundry, OpenZeppelin 5.5 (vendored in `lib/`). Testnet only and not third-party audited: see [SECURITY.md](../../../SECURITY.md).

## Architecture

The marketplace is split in three so each contract stays under the 24 KB size limit.

```
user ──▶ Marketplace (router) ──┬──▶ MarketplaceCore   listings, sales, collections, fees, royalties
                                └──▶ MarketplaceBids   token and collection bids
LaunchPad ──▶ deploys Hyperc (ERC-721) collections and registers them in Core
```

| Contract | Role |
|---|---|
| `Marketplace.sol` | Router that users call. It owns Core and Bids, forwards calls and emits no marketplace events of its own |
| `MarketplaceCore.sol` | Listings, purchases, collection registry, fees and ERC-2981 royalties |
| `MarketplaceBids.sol` | Token bids and collection bids, including acceptance |
| `LaunchPad.sol` | Permissionless factory for ERC-721 collections. With `core = address(0)` (Seaport chains) it skips registration |
| `MERC721.sol` | `Hyperc`, the collection LaunchPad deploys |
| `Faucet.sol` | Ownerless testnet faucet |
| `BoundedStaticCall.sol` | Bounded static calls to untrusted collections |

## MARKET and Sepolia DeFi

The MARKET suite lives in `src/MarketToken.sol`, `src/MarketAirdrop.sol`, and
`src/MarketStaking.sol`. Deploy all three and fund the public airdrop and
staking reserve with:

```bash
forge script script/DeployMarketSuite.s.sol:DeployMarketSuite \
  --rpc-url sepolia --broadcast --slow --gas-estimate-multiplier 1000
```

The command reads `PRIVATE_KEY` from the ignored `.env`. Defaults fund each
contract with 100 million MARKET; set `AIRDROP_FUND` or `STAKING_FUND` to
different whole-token amounts if needed. Confirm the transaction receipts
before using the addresses. The current Sepolia deployment is recorded in
[`deployments/market-suite-sepolia.json`](deployments/market-suite-sepolia.json).

The Marketplace's Swap page opens the official Uniswap interface on Sepolia.
Uniswap's Universal Router routes trades across supported v2, v3 and v4 pools;
its Position interface provides pool creation and liquidity management. V2
uses full-range liquidity, while v3/v4 use concentrated liquidity. Current
official v4 Sepolia deployments include PoolManager
`0xE03A1074c86CFeDd5C142C4F04F1a1536e203543`, PositionManager
`0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4`, and Universal Router 2.1.2
`0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3`. See the
[Uniswap v4 deployment list](https://developers.uniswap.org/docs/protocols/v4/deployments)
for the current contract set.

Things to know when integrating:

- **NFT approvals go to MarketplaceCore**, not to the router.
- Accepting a bid takes minimum price and minimum seller proceeds bounds, so a fee or royalty change cannot underpay the seller.
- Sale proceeds are credited, then collected with `withdraw()`.
- Limits: marketplace fee 10%, royalty 20%, listing duration 30 days.

## Build and test

```bash
forge build
forge test
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-path 'test/fork/*'   # Seaport fork tests
```

After changing a contract, regenerate the ABIs from the repository root with `pnpm --filter @marketplace/contracts generate:abis`. CI fails if they are out of date.

## Deploy

Deployment is three separate steps (deploy, configure, verify). Follow [DEPLOYMENT.md](DEPLOYMENT.md). Verified records live in `deployments/`.

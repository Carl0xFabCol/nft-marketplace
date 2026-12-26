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
| `MarketToken.sol` | MARKET, the protocol token: a plain ERC-20 with a fixed supply |
| `MarketAirdrop.sol` | Gives 100 MARKET per wallet and day |
| `Staking.sol` | Stake MARKET, earn the fees of the marketplace in ETH ([audit](../../../docs/STAKING_AUDIT.md)) |
| `BoundedStaticCall.sol` | Bounded static calls to untrusted collections |

Things to know when integrating:

- **NFT approvals go to MarketplaceCore**, not to the router.
- Accepting a bid takes minimum price and minimum seller proceeds bounds, so a fee or royalty change cannot underpay the seller.
- Sale proceeds are credited, then collected with `withdraw()`.
- Limits: marketplace fee 10%, royalty 20%, listing duration 30 days.
- **Fees go to `feeReceiver`, which has to pull them** from Core and Bids with `withdraw()`. `Staking.collectFees()` does it, and shares them out over 7 days; an account without a way to call it would never see them.

## Build and test

```bash
forge build
forge test
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-path 'test/fork/*'   # Seaport fork tests
```

After changing a contract, regenerate the ABIs from the repository root with `pnpm --filter @marketplace/contracts generate:abis`. CI fails if they are out of date.

## Deploy

Deployment is three separate steps (deploy, configure, verify). Follow [DEPLOYMENT.md](DEPLOYMENT.md). Verified records live in `deployments/`.

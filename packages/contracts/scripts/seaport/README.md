# Seaport on test and new chains

Where Hypermarket trades through Seaport 1.6 (`SEAPORT_CHAINS` in `@marketplace/shared`):

| Chain | Seaport 1.6 | Wrapped native | Status (checked 2026-12-16) |
| --- | --- | --- | --- |
| Elysium mainnet (99901) | canonical | WHYPE `0xbA87…5E81` | deployed by OpenSea |
| Sepolia (11155111) | canonical | WETH `0x7b79…E7f9` | deployed by OpenSea |
| Elysium testnet (99801) | not deployed | to be chosen | use `deploy-canonical.ts` |

## Deploying Seaport where it is missing (Elysium testnet)

`deploy-canonical.ts` replays the official steps from ProjectOpenSea/seaport
`docs/Deploying.md` (calldata copied verbatim into `canonical-deployment.json`,
with the doc's sha256). The result is the **same canonical addresses** as on
mainnet, so no per-chain Seaport address is needed.

```bash
# Report only
RPC_URL=https://testnet-rpc.elysium.kinetiq.xyz pnpm --filter @marketplace/contracts deploy:seaport
# Deploy (the key pays gas and sends 0.01 to the keyless deployer)
RPC_URL=https://testnet-rpc.elysium.kinetiq.xyz PRIVATE_KEY=0x... CONFIRM_DEPLOY_SEAPORT=true \
  pnpm --filter @marketplace/contracts deploy:seaport
```

Step 1 publishes a pre-EIP-155 transaction (the keyless CREATE2 deployer). If
the chain refuses unprotected transactions, ask the chain operator to deploy the
`IMMUTABLE_CREATE2_FACTORY` (0x0000000000ffe8b47b3e2130213b802212439497), as
on Elysium mainnet; the script then skips the first three steps.
`deploy-canonical.test.ts` runs the whole sequence on a blank Anvil chain.

After it succeeds, add the chain to `SEAPORT_CHAINS` with its wrapped native
token, then deploy the standalone LaunchPad (`foundry/script/DeployLaunchPadSeaport.s.sol`)
and record it in `src/launchpad.ts`.

## Opening a chain for trading

1. A `marketplace_fee_config` row for the chain (`fee_bps`, `fee_recipient`).
   Without it `/api/orders` rejects orders for that chain.
2. The indexer with `CHAIN_ID=<chain>` and its cursor at the opening block.

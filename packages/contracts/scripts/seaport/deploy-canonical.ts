// Deploys Seaport 1.6 and its ConduitController at their canonical addresses
// on a chain that does not have them yet (Elysium testnet), by replaying the
// official steps in ProjectOpenSea/seaport docs/Deploying.md. The calldata is
// copied verbatim into canonical-deployment.json (with the doc's sha256).
// Every step is skipped when its contract already exists, so re-running is safe.
//
//   RPC_URL=https://testnet-rpc.elysium.kinetiq.xyz PRIVATE_KEY=0x... CONFIRM_DEPLOY_SEAPORT=true \
//     pnpm --filter @marketplace/contracts deploy:seaport
//
// Without CONFIRM_DEPLOY_SEAPORT=true it only reports what is missing.
// Step 1 needs the chain to accept a pre-EIP-155 transaction (the keyless
// deployer); it is skipped where the CREATE2 factory already exists.

import { readFileSync } from "node:fs"
import path from "node:path"
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem"
import { privateKeyToAccount } from "viem/accounts"

type Step = { name: string; deploys: Address; kind: "publish"; rawTx: Hex } | { name: string; deploys: Address; kind: "send"; to: Address; data: Hex }
type Plan = { keylessDeployer: Address; keylessDeployerFunding: string; steps: Step[] }

export const CANONICAL: Plan = JSON.parse(readFileSync(path.join(__dirname, "canonical-deployment.json"), "utf8"))

const seaportInfoAbi = parseAbi(["function name() view returns (string)", "function information() view returns (string version, bytes32 domainSeparator, address conduitController)"])

export async function deployCanonicalSeaport(opts: { rpcUrl: string; privateKey?: Hex; confirm: boolean; log?: (m: string) => void }) {
  const log = opts.log ?? console.log
  const client = createPublicClient({ transport: http(opts.rpcUrl) })
  const chainId = await client.getChainId()
  const account = opts.privateKey ? privateKeyToAccount(opts.privateKey) : undefined
  const wallet = account ? createWalletClient({ account, transport: http(opts.rpcUrl) }) : undefined
  const chain = { id: chainId, name: `chain-${chainId}`, nativeCurrency: { name: "native", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [opts.rpcUrl] } } }

  log(`Chain ${chainId}`)
  for (const step of CANONICAL.steps) {
    const code = await client.getCode({ address: step.deploys })
    if (code && code !== "0x") {
      log(`✓ ${step.name} already at ${step.deploys}`)
      continue
    }
    if (!opts.confirm || !wallet || !account) {
      log(`✗ ${step.name} missing at ${step.deploys} (set PRIVATE_KEY and CONFIRM_DEPLOY_SEAPORT=true to deploy)`)
      continue
    }
    log(`→ deploying ${step.name}`)
    let hash: Hex
    if (step.kind === "publish") {
      const funding = BigInt(CANONICAL.keylessDeployerFunding)
      const balance = await client.getBalance({ address: CANONICAL.keylessDeployer })
      if (balance < funding) {
        const fund = await wallet.sendTransaction({ chain, to: CANONICAL.keylessDeployer, value: funding - balance })
        await client.waitForTransactionReceipt({ hash: fund })
      }
      hash = await client.sendRawTransaction({ serializedTransaction: step.rawTx })
    } else {
      hash = await wallet.sendTransaction({ chain, to: step.to, data: step.data })
    }
    const receipt = await client.waitForTransactionReceipt({ hash })
    if (receipt.status !== "success") throw new Error(`${step.name}: transaction ${hash} reverted`)
    const after = await client.getCode({ address: step.deploys })
    if (!after || after === "0x") throw new Error(`${step.name}: no code at ${step.deploys} after ${hash}`)
    log(`✓ ${step.name} deployed at ${step.deploys} (tx ${hash})`)
  }

  const seaport = CANONICAL.steps[CANONICAL.steps.length - 1].deploys
  const code = await client.getCode({ address: seaport })
  if (!code || code === "0x") return { deployed: false as const }
  const [name, [version, , conduitController]] = await Promise.all([
    client.readContract({ address: seaport, abi: seaportInfoAbi, functionName: "name" }),
    client.readContract({ address: seaport, abi: seaportInfoAbi, functionName: "information" }),
  ])
  log(`Seaport: name=${name} version=${version} conduitController=${conduitController}`)
  return { deployed: true as const, name, version, conduitController, seaport }
}

if (require.main === module) {
  const rpcUrl = process.env.RPC_URL
  if (!rpcUrl) throw new Error("RPC_URL is required")
  deployCanonicalSeaport({
    rpcUrl,
    privateKey: process.env.PRIVATE_KEY as Hex | undefined,
    confirm: process.env.CONFIRM_DEPLOY_SEAPORT === "true",
  }).catch((e) => {
    console.error(e)
    process.exit(1)
  })
}

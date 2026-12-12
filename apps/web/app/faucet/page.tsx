import type { Metadata } from "next"
import { DATA_CHAIN_ID, chainLabel } from "@/lib/chainGuard"
import { faucetState } from "@/lib/faucet"
import { FaucetPanel } from "@/components/faucet/FaucetPanel"

export const metadata: Metadata = {
  title: "Faucet",
  description: "Claim free test ETH to try the marketplace demo.",
}

export default function FaucetPage() {
  const state = faucetState(DATA_CHAIN_ID)

  return (
    <div className="frame workspace faucet">
      <header className="mb-8">
        <span className="eyebrow">{chainLabel(DATA_CHAIN_ID)} testnet</span>
        <h1 className="text-4xl font-bold mb-2">Faucet</h1>
        <p className="text-(--muted) max-w-xl">Claim test funds to mint, list, bid and buy on {chainLabel(DATA_CHAIN_ID)}.</p>
      </header>

      {state.status === "live" ? (
        <FaucetPanel faucet={state.address} chainId={DATA_CHAIN_ID} />
      ) : (
        <p className="card rounded-xl border border-(--text)/15 p-6 text-sm text-(--muted)">The faucet is not deployed on {chainLabel(DATA_CHAIN_ID)} yet.</p>
      )}
    </div>
  )
}

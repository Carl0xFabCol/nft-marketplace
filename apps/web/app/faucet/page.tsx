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
    <div className="w-full max-w-4xl mx-auto px-4 pt-24 pb-16">
      <header className="mb-8">
        <h1 className="text-4xl font-bold mb-2">Faucet</h1>
        <p className="text-(--muted) max-w-xl">Free test funds for {chainLabel(DATA_CHAIN_ID)}, so you can mint, list, bid and buy without hunting for a public faucet.</p>
      </header>

      {state.status === "live" ? (
        <FaucetPanel faucet={state.address} chainId={DATA_CHAIN_ID} />
      ) : (
        <p className="card rounded-xl border border-(--text)/15 p-6 text-sm text-(--muted)">The faucet is not deployed on {chainLabel(DATA_CHAIN_ID)} yet.</p>
      )}
    </div>
  )
}

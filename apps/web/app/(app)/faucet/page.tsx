import type { Metadata } from "next"
import Image from "next/image"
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
      <header className="wall-banner">
        <div className="wall-art"><Image src="/art/day/faucet.webp" alt="" width={1536} height={1024} preload sizes="(max-width: 720px) 100vw, 640px" /></div>
        <h1 className="relative mb-2">Faucet</h1>
        <p className="relative max-w-sm">Claim test funds to mint, list, bid and buy on the {chainLabel(DATA_CHAIN_ID)} testnet.</p>
      </header>

      {state.status === "live" ? (
        <FaucetPanel faucet={state.address} chainId={DATA_CHAIN_ID} />
      ) : (
        <p className="card rounded-xl border border-(--text)/15 p-6 text-sm text-(--muted)">The faucet is not deployed on {chainLabel(DATA_CHAIN_ID)} yet.</p>
      )}
    </div>
  )
}

import "../../bays.css"
import type { Metadata } from "next"
import { AirdropPanel } from "@/components/airdrop/AirdropPanel"

export const metadata: Metadata = { title: "Airdrop", description: "Claim free MARKET on the Sepolia testnet, once a day." }

export default function AirdropPage() {
  return (
    <div className="frame workspace">
      <header className="mb-8">
        <h1>Airdrop</h1>
        <p className="text-(--muted) mt-1">Free MARKET to try everything here. Come back for more every day.</p>
      </header>
      <AirdropPanel />
    </div>
  )
}

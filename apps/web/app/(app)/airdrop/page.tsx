import type { Metadata } from "next"
import { AirdropPanel } from "@/components/market/MarketSuitePanels"

export const metadata: Metadata = { title: "Airdrop", description: "Solicita MARKET en Sepolia." }

export default function AirdropPage() {
  return <div className="frame workspace"><header className="wall-banner"><h1 className="relative mb-2">Airdrop</h1><p className="relative max-w-md">Recibe MARKET de prueba para explorar el Marketplace y sus pools en Sepolia.</p></header><AirdropPanel /></div>
}

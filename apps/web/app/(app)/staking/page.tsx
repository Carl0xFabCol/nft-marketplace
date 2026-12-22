import type { Metadata } from "next"
import { StakingPanel } from "@/components/market/MarketSuitePanels"

export const metadata: Metadata = { title: "Staking", description: "Deposita MARKET y consulta recompensas en Sepolia." }

export default function StakingPage() {
  return <div className="frame workspace"><header className="wall-banner"><h1 className="relative mb-2">Staking</h1><p className="relative max-w-md">Deposita MARKET, consulta tus recompensas acumuladas y retira cuando quieras.</p></header><StakingPanel /></div>
}

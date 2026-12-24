import "../../bays.css"
import "../../swap.css"
import "../../pools.css"
import type { Metadata } from "next"
import { StakingPanel } from "@/components/staking/StakingPanel"

export const metadata: Metadata = { title: "Staking", description: "Stake MARKET and earn the fees of the marketplace, in ETH." }

export default function StakingPage() {
  return <div className="frame discover"><StakingPanel /></div>
}

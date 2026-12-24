import "../../bays.css"
import type { Metadata } from "next"
import { AirdropPanel } from "@/components/airdrop/AirdropPanel"

export const metadata: Metadata = { title: "Airdrop", description: "Claim free MARKET on the Sepolia testnet, once a day." }

export default function AirdropPage() {
  return <div className="frame discover"><AirdropPanel /></div>
}

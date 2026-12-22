import "../../../bays.css"
import type { Metadata } from "next"
import { SwapPanel } from "@/components/swap/SwapPanel"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { tokensFromPath } from "@/services/tokens.service"

interface Props {
  params: Promise<{ pair?: string[] }>
}

export const metadata: Metadata = { title: "Swap", description: "Swap tokens in the Uniswap v4 pools of the Sepolia testnet." }

// /swap, and /swap/ETH/USDC the first time somebody asks for it. The tokens are in the path and
// not in a query: only the browser can read one of those, and React would empty the page meanwhile.
export const generateStaticParams = () => [{ pair: [] }]

export default async function SwapPage({ params }: Props) {
  const [from, to] = await tokensFromPath((await params).pair)
  return (
    <div className="frame workspace swap">
      <header>
        <h1>Swap</h1>
        <p>At the best price among the Uniswap v4 pools of {chainLabel(DATA_CHAIN_ID)}.</p>
      </header>
      <SwapPanel from={from} to={to} />
    </div>
  )
}

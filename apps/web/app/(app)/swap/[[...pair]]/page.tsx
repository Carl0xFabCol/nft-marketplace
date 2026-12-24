import "../../../bays.css"
import "../../../swap.css"
import type { Metadata } from "next"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"
import { LatestSwaps } from "@/components/swap/LatestSwaps"
import { SwapStand } from "@/components/swap/SwapStand"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { PoolService } from "@/services/pools.service"
import { tokensFromPath } from "@/services/tokens.service"

interface Props {
  params: Promise<{ pair?: string[] }>
}

export const metadata: Metadata = { title: "Swap", description: "Swap tokens in the Uniswap v4 pools of the Sepolia testnet." }

// Rendered again in the background at most once a minute, for the ranking and the latest swaps.
export const revalidate = 60
// /swap, and /swap/ETH/USDC the first time somebody asks for it. The tokens are in the path and
// not in a query: only the browser can read one of those, and React would empty the page meanwhile.
export const generateStaticParams = () => [{ pair: [] }]

export default async function SwapPage({ params }: Props) {
  const [from, to] = await tokensFromPath((await params).pair)
  // People can swap without the ranking, so the page does not need it.
  const market = await PoolService.getMarket().catch((error) => {
    console.error("The pools could not be read:", error instanceof Error ? error.name : error)
    return null
  })
  return (
    <div className="frame discover">
      {market && <RefreshWhenOld renderedAt={market.readAt} />}
      <LatestSwaps market={market} />
      <div className="swap">
        <SwapStand from={from} to={to} tokens={market?.tokens ?? null} about={`At the best price among the Uniswap v4 pools of ${chainLabel(DATA_CHAIN_ID)}.`} />
      </div>
    </div>
  )
}

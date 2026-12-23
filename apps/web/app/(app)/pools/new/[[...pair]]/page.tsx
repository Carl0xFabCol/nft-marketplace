import "../../../../bays.css"
import "../../../../swap.css"
import "../../../../pools.css"
import type { Metadata } from "next"
import { NewPosition } from "@/components/pools/NewPosition"
import { tokensFromPath } from "@/services/tokens.service"

interface Props {
  params: Promise<{ pair?: string[] }>
}

export const metadata: Metadata = { title: "New position", description: "Provide liquidity to a Uniswap v4 pool, or create one." }

// /pools/new, and /pools/new/ETH/MARKET the first time somebody asks for it. See /swap.
export const generateStaticParams = () => [{ pair: [] }]

export default async function NewPositionPage({ params }: Props) {
  const [a, b] = await tokensFromPath((await params).pair)
  return (
    <div className="frame workspace">
      <header className="pool-title">
        <h1>New position</h1>
        <p>Put two tokens to work in a pool and earn a part of every swap. If the pool does not exist, your deposit creates it.</p>
      </header>
      <NewPosition a={a} b={b} />
    </div>
  )
}

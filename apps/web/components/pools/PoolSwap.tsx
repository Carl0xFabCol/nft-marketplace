"use client"

import { useState } from "react"
import { SwapForm, type Pair } from "@/components/swap/SwapForm"
import type { Tokens } from "./useDeposit"

/** The form to swap, next to a pool. Loaded with next/dynamic when it is asked for. */
export default function PoolSwap({ tokens }: { tokens: Tokens }) {
  const [pair, setPair] = useState<Pair>(tokens)
  return <SwapForm pair={pair} onPair={setPair} />
}

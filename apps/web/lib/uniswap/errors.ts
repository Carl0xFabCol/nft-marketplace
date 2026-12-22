// lib/uniswap/errors.ts
import { contractErrorMessage, contractErrorName } from "@/lib/contractErrors"

const PRICE_MOVED = "The price moved more than your slippage allows. Nothing changed hands: try again, or allow more slippage."
const TOO_LATE = "This took too long and expired. Try again."

const MESSAGES: Record<string, string> = {
  V4TooLittleReceived: PRICE_MOVED,
  MaximumAmountExceeded: PRICE_MOVED,
  MinimumAmountInsufficient: PRICE_MOVED,
  TransactionDeadlinePassed: TOO_LATE,
  DeadlinePassed: TOO_LATE,
}

/** One readable sentence for anything a swap or a position can fail with. */
export function uniswapErrorMessage(error: unknown, fallback: string): string {
  const name = contractErrorName(error)
  return (name && MESSAGES[name]) || contractErrorMessage(error, fallback)
}

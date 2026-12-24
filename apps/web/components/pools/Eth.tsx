import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { formatNumber } from "@/lib/uniswap/format"

/** An amount of the native currency, or a dash when it is not known. */
export function Eth({ amount }: { amount: number | null }) {
  return amount === null ? "—" : <>{formatNumber(amount)} <NativeSymbol className="unit" /></>
}

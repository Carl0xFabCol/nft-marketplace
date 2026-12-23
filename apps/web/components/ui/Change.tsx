import { formatPercent } from "@/lib/uniswap/format"

/** How much a figure went up or down: "+1.2%", with its color. Nothing when it is not known. */
export function Change({ value }: { value: number | null }) {
  if (value === null) return null
  const text = formatPercent(Math.abs(value))
  if (text === "0%") return <span className="change">0%</span>
  return <span className={value > 0 ? "change in-range" : "change failure"}>{value > 0 ? "+" : "−"}{text}</span>
}

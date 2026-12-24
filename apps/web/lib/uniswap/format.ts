// lib/uniswap/format.ts
//
// Amounts are cut, never rounded up: nobody should read a balance they do not have.

import { formatUnits, parseUnits } from "viem"

/** "1,234.56", "0.00012345". Up to `digits` significant digits. */
export function formatAmount(amount: bigint, decimals: number, digits = 6): string {
  const [whole, fraction = ""] = formatUnits(amount, decimals).split(".")
  if (whole !== "0") {
    const cut = fraction.slice(0, Math.max(0, digits - whole.length)).replace(/0+$/, "")
    return BigInt(whole).toLocaleString("en-US") + (cut && `.${cut}`)
  }
  const zeros = fraction.search(/[1-9]/)
  if (zeros < 0) return "0"
  if (zeros >= 9) return "<0.000000001"
  return `0.${fraction.slice(0, zeros + digits).replace(/0+$/, "")}`
}

/** An amount as somebody would type it, to put in a field: whole, or cut to `digits`. */
export function toField(amount: bigint, decimals: number, digits?: number): string {
  const short = digits === undefined ? "<" : formatAmount(amount, decimals, digits)
  return short.startsWith("<") ? formatUnits(amount, decimals) : short.replaceAll(",", "")
}

const plain = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 })
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 })

const brief = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4, maximumFractionDigits: 20 })

/** A price or a figure that is only read: "47,461", "0.000021090", "1.2M". */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value) || value > 1e15) return "∞"
  if (value < 1e-15) return "0"
  return value >= 1e6 ? short.format(value) : plain.format(value)
}

/** The same where there is little room: four digits are enough for a small price. */
export const formatBrief = (value: number) => (value >= 1e-15 && value < .01 ? brief.format(value) : formatNumber(value))

export function formatPercent(rate: number): string {
  const percent = Math.round(rate * 10_000) / 100
  return rate > 0 && percent === 0 ? "<0.01%" : `${plain.format(percent)}%`
}

/** The amount somebody typed, or undefined. Phones in many languages write the decimal point as a comma. */
export function parseAmount(text: string, decimals: number): bigint | undefined {
  const value = text.trim().replace(",", ".")
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return undefined
  const [whole, fraction = ""] = value.split(".")
  return parseUnits(`${whole || "0"}.${fraction.slice(0, decimals)}`, decimals)
}

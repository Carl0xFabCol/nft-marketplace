"use client"

import { useState } from "react"
import { SlidersHorizontal } from "lucide-react"
import { useSlippage } from "@/hooks/useUniswap"
import { formatPercent } from "@/lib/uniswap/format"

const CHOICES = [10, 50, 100]

/** How much worse than shown a price may get before the transaction gives up: a chip that opens the choices. */
export function Slippage() {
  const [bps, change] = useSlippage()
  const [custom, setCustom] = useState<string | null>(null)
  const other = !CHOICES.includes(bps)

  return (
    <details
      className="slippage"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}
      onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.open = false }}
    >
      <summary className={bps > 500 ? "warning" : undefined}><SlidersHorizontal size={14} /> Slippage {formatPercent(bps / 10_000)}</summary>
      {/* Focusable, so that a click on its text does not close it. */}
      <div tabIndex={-1}>
        <p className="note">If the price gets worse than this before your transaction arrives, nothing happens.</p>
        <div className="choices" role="group" aria-label="Slippage allowed">
          {CHOICES.map((choice) => (
            <button key={choice} type="button" aria-pressed={bps === choice && custom === null} onClick={() => { setCustom(null); change(choice) }}>{formatPercent(choice / 10_000)}</button>
          ))}
          {custom === null
            ? <button type="button" aria-pressed={other} onClick={() => setCustom(String(bps / 100))}>{other ? formatPercent(bps / 10_000) : "Other"}</button>
            : (
              <label className="field min-h-[34px]! w-20">
                <input
                  autoFocus inputMode="decimal" aria-label="Slippage allowed, in percent" value={custom}
                  onChange={(e) => {
                    setCustom(e.target.value)
                    const percent = Number(e.target.value.replace(",", "."))
                    if (percent > 0 && percent <= 50) change(percent * 100)
                  }}
                />%
              </label>
            )}
        </div>
        {bps > 500 && <p className="note warning">With this much, others can make you pay a worse price on purpose.</p>}
      </div>
    </details>
  )
}

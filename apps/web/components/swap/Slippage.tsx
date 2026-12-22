"use client"

import { useState } from "react"
import { useSlippage } from "@/hooks/useUniswap"
import { formatPercent } from "@/lib/uniswap/format"

const CHOICES = [10, 50, 100]

/** How much worse than shown a price may get before the transaction gives up. */
export function Slippage() {
  const [bps, change] = useSlippage()
  const [custom, setCustom] = useState<string | null>(null)
  const other = !CHOICES.includes(bps)

  return (
    <div className="grid gap-2">
      <div className="flex justify-between text-sm">
        <span className="text-(--muted)">Slippage allowed</span>
        <b className="font-semibold">{formatPercent(bps / 10_000)}</b>
      </div>
      <div className="choices" role="group" aria-label="Slippage allowed">
        {CHOICES.map((choice) => (
          <button key={choice} type="button" aria-pressed={bps === choice && custom === null} onClick={() => { setCustom(null); change(choice) }}>{formatPercent(choice / 10_000)}</button>
        ))}
        <button type="button" aria-pressed={other || custom !== null} onClick={() => setCustom(String(bps / 100))}>Other</button>
        {custom !== null && (
          <label className="field min-h-[34px]! w-24">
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
  )
}

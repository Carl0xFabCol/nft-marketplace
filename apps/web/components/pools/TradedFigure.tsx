"use client"

import { useState } from "react"
import { Change } from "@/components/ui/Change"
import { changeOf, type Traded } from "@/lib/uniswap/trades"
import { Eth } from "./Eth"

/** A total of the last day or week, and how the day compares with the one before. */
export function TradedFigure({ label, traded }: { label: string; traded: Traded }) {
  const [period, setPeriod] = useState<"day" | "week">("day")
  const change = changeOf(traded.day, traded.dayBefore)
  return (
    <div>
      <dt>
        {label}
        {traded.week === null ? <small>24h</small> : <span className="period" role="group" aria-label={`${label}: for how long`}>
          <button type="button" aria-pressed={period === "day"} onClick={() => setPeriod("day")}>Day</button>
          <button type="button" aria-pressed={period === "week"} onClick={() => setPeriod("week")}>Week</button>
        </span>}
      </dt>
      <dd><Eth amount={traded[period]} /><small>{period === "day" && change !== null && <><Change value={change} /> on the day before</>}</small></dd>
    </div>
  )
}

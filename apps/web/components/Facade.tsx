"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { startSmoke } from "./smoke"

/** The landing sections as one tall building, behind a single sheet of smoke. */
export function Facade({ children }: { children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // "waiting" shows a flat dark cover, so the façade never flashes uncovered.
  const [smoke, setSmoke] = useState<"waiting" | "on" | "off">("waiting")
  // A busy or reset GPU can drop the context. Try again on a fresh canvas.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!area.current || !canvas.current) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let retry = 0
    const stop = startSmoke(canvas.current, area.current, () => setSmoke("on"), () => {
      setSmoke("off")
      if (attempt < 3) retry = window.setTimeout(() => setAttempt(attempt + 1), 1500)
    })
    if (stop) return () => {
      clearTimeout(retry)
      stop()
    }
    const failed = requestAnimationFrame(() => setSmoke("off"))
    return () => cancelAnimationFrame(failed)
  }, [attempt])

  return (
    <div ref={area} className="facade" data-smoke={smoke}>
      {children}
      <div className="facade-smoke" aria-hidden="true"><canvas key={attempt} ref={canvas} /></div>
    </div>
  )
}

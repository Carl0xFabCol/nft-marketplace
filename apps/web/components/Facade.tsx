"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { startSmoke } from "./smoke"

/** The landing sections as one tall building, behind a single sheet of smoke. */
export function Facade({ children }: { children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // "waiting" shows a flat green cover, so the façade never flashes uncovered.
  const [smoke, setSmoke] = useState<"waiting" | "on" | "off">("waiting")

  useEffect(() => {
    if (!area.current || !canvas.current) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const sections = Array.from(area.current.querySelectorAll<HTMLElement>(":scope > section"))
    const stop = startSmoke(canvas.current, area.current, sections, () => setSmoke("on"), () => setSmoke("off"))
    if (stop) return stop
    const failed = requestAnimationFrame(() => setSmoke("off"))
    return () => cancelAnimationFrame(failed)
  }, [])

  return (
    <div ref={area} className="facade" data-smoke={smoke}>
      {children}
      <div className="facade-smoke" aria-hidden="true"><canvas ref={canvas} /></div>
    </div>
  )
}

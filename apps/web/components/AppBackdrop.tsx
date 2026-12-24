"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { startSmoke } from "./smoke"

/** What is behind every page of the app: the façade of the three saints, under a sheet of smoke. */
export function AppBackdrop() {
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
    <div ref={area} className="backdrop" data-smoke={smoke} aria-hidden="true">
      {/* It stays in the dark behind the smoke, so it needs no more pixels than this. */}
      <Image src="/patrons.webp" alt="" fill sizes="(max-width: 720px) 540px, 1920px" />
      <canvas key={attempt} ref={canvas} />
    </div>
  )
}

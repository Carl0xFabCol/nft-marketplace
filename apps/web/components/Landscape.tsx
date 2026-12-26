"use client"

import Image from "next/image"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { startLandscape } from "./landscapeScene"

/**
 * The road to the basilica. It stays on screen while its children scroll over it.
 * A picture of its start is shown until it runs, and with reduced motion or no WebGL.
 */
export function Landscape({ children }: { children: ReactNode }) {
  const journey = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(false)
  // A busy or reset GPU can drop the context. Try again on a fresh canvas.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!journey.current || !canvas.current) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let retry = 0
    const stop = startLandscape(canvas.current, journey.current, () => setOn(true), () => {
      setOn(false)
      if (attempt < 3) retry = window.setTimeout(() => setAttempt(attempt + 1), 1500)
    })
    return () => {
      clearTimeout(retry)
      stop?.()
    }
  }, [attempt])

  return (
    <div ref={journey} className="journey">
      <div className="scene">
        <div data-on={on}>
          <Image src="/scene/day/morning.webp" width={2200} height={1240} preload sizes="(max-aspect-ratio: 1) 200vh, 100vw"
            alt="A Roman road on a sunny morning, among gardens. It passes under a triumphal arch, between two angels, towards a domed basilica." />
          <canvas key={attempt} ref={canvas} aria-hidden="true" />
        </div>
      </div>
      {children}
    </div>
  )
}

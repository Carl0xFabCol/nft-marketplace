"use client"

import { createContext, useEffect, useState, type ReactNode } from "react"

/** As long as the closing animations of [data-closing] in globals.css. */
const CLOSE_MS = 200
/** What a dialog that turns out of its button takes, each way (useTurn.ts). */
export const TURN_MS = 560

/** False while the content is on its way out. */
export const PresenceContext = createContext(true)

/** Keeps its content for a moment after it is taken away, so that it can fade out. */
export function Presence({ children, closeMs = CLOSE_MS }: { children: ReactNode; closeMs?: number }) {
  const open = Boolean(children)
  const [last, setLast] = useState<ReactNode>(null)
  if (open && last !== children) setLast(children)

  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setLast(null), closeMs)
    return () => clearTimeout(timer)
  }, [open, closeMs])

  if (!open && !last) return null
  return (
    <PresenceContext value={open}>
      <div className="contents" data-closing={open ? undefined : ""} inert={!open}>{open ? children : last}</div>
    </PresenceContext>
  )
}

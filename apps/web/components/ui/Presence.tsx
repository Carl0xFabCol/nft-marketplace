"use client"

import { useEffect, useState, type ReactNode } from "react"

/** As long as the closing animations of [data-closing] in globals.css. */
const CLOSE_MS = 200

/** Keeps its content for a moment after it is taken away, so that it can fade out. */
export function Presence({ children }: { children: ReactNode }) {
  const open = Boolean(children)
  const [last, setLast] = useState<ReactNode>(null)
  if (open && last !== children) setLast(children)

  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setLast(null), CLOSE_MS)
    return () => clearTimeout(timer)
  }, [open])

  if (!open && !last) return null
  return <div className="contents" data-closing={open ? undefined : ""} inert={!open}>{open ? children : last}</div>
}

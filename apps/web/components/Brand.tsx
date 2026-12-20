"use client"

import Link from "next/link"
import { useState, type CSSProperties } from "react"

// Each row follows the slant of the H. Keep the two notches and the loose pixels.
const rows = [
  "##  ##",
  "##  ##",
  " #  ##",
  "######",
  "######",
  " #  ##",
  "##  ##",
  "##  ##",
]
const pixels = [
  [18, 32, 9], [10, 50, 8], [4, 34, 6], [3, 65, 5],
  ...rows.flatMap((row, y) => [...row].flatMap((cell, x) =>
    cell === "#" ? [[37 + x * 10.5 - y * 3, 14 + y * 9, 10.5]] : []
  )),
]

const fragments = pixels.map(([x, y, size], i) => {
  const angle = i * 2.4
  const style = {
    "--dx": `${Math.round(26 * Math.cos(angle) - (100 - x) * 0.45)}px`,
    "--dy": `${Math.round(35 * Math.sin(angle) + (y - 46) * 0.4)}px`,
    animationDelay: `${x * 1.4}ms`,
  } as CSSProperties
  const height = Math.min(size, 9)
  return <path key={i} style={style} d={`M${x} ${y}h${size}l${-height / 3} ${height}h${-size}Z`} />
})

export function Brand({ onClick }: { onClick?: () => void }) {
  const [scattering, setScattering] = useState(false)
  function scatter() {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setScattering(true)
  }

  return (
    <Link href="/" className="brand" onClick={onClick} aria-label="Hypermarket home"
      onMouseEnter={scatter} onFocus={scatter}>
      <svg width="37" height="32" viewBox="0 7 100 86" fill="currentColor" aria-hidden="true"
        className={scattering ? "scattering" : undefined}>
        <path onAnimationEnd={() => setScattering(false)}
          d="M37 14H59L50 40H69L78 14H100L76 86H54L63 59H44L35 86H13L19 68H28L31 59H22L28 41H37L40 32H31ZM18 32H27L24 41H15ZM10 50H18L15 58H7ZM4 34H10L8 40H2ZM3 65H8L6 71H1Z" />
        {scattering && <g>{fragments}</g>}
      </svg>
      <span>Hypermarket</span>
    </Link>
  )
}

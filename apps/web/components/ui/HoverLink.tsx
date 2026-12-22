"use client"

import { useState, type ComponentProps } from "react"
import Link from "next/link"

/**
 * A link that prefetches its page when the pointer or the focus reaches it. A
 * plain Link does it as soon as it is on screen: every page would download the
 * code of the whole menu while it starts, and a grid of NFTs would render a page
 * on the server for each card in view.
 */
export function HoverLink(props: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false)
  const warm = () => setNear(true)
  return <Link {...props} prefetch={near ? null : false} onPointerEnter={warm} onTouchStart={warm} onFocus={warm} />
}

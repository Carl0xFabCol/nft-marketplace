"use client"

import { useEffect, useRef } from "react"
import { usePathname, useRouter } from "next/navigation"
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types"

// The camera runs down the road while the page goes dark: keep in step with transition.css.
const LEAVE_MS = 750
// Give up on a page or an image that never arrives.
const PAGE_LIMIT_MS = 20_000
const IMAGES_LIMIT_MS = 6_000

const root = () => document.documentElement

/** The internal page a plain click leads to, or null when the browser should handle it. */
function destination(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null
  const url = new URL(link.href)
  if (url.origin !== location.origin || url.pathname === location.pathname) return null
  return url.pathname + url.search + url.hash
}

/** How much of the new page is here, from 0 to 1: first its content, then the images in view. */
function arrived() {
  const main = document.querySelector("main")
  if (!main || main.querySelector("[data-loading]")) return 0
  const images = Array.from(main.querySelectorAll("img")).filter(image => {
    const box = image.getBoundingClientRect()
    return box.width > 0 && box.top < innerHeight && box.bottom > 0
  })
  const loaded = images.filter(image => image.complete).length
  return images.length ? .4 + .6 * loaded / images.length : 1
}

/**
 * Smooths the change of page: a bar that follows the load, and a dissolve when
 * leaving the landing. The next page downloads while the landing fades.
 */
export function RouteTransition() {
  const router = useRouter()
  const pathname = usePathname()
  const bar = useRef<HTMLDivElement>(null)
  const changed = useRef<() => void>(() => {})

  useEffect(() => {
    const element = bar.current
    if (!element) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let phase: "idle" | "waiting" | "arriving" = "idle"
    let value = 0, since = 0, last = 0, frame = 0, push = 0

    const paint = () => { element.style.transform = `scaleX(${value})` }
    const stop = () => {
      phase = "idle"
      delete element.dataset.on
      window.dispatchEvent(new Event("menu-stay"))
      delete root().dataset.leaving
    }
    const tick = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000)
      last = now
      if (phase === "waiting") {
        // Nothing to measure until the server answers: creep, ever slower.
        value += (.45 - value) * (1 - Math.exp(-dt * .9))
        if (now - since > PAGE_LIMIT_MS) return stop()
      } else {
        const part = now - since > IMAGES_LIMIT_MS ? 1 : arrived()
        value += (.5 + .5 * part - value) * (1 - Math.exp(-dt * 9))
        if (part === 1 && value > .995) {
          value = 1
          paint()
          return stop()
        }
      }
      paint()
      frame = requestAnimationFrame(tick)
    }
    const start = () => {
      cancelAnimationFrame(frame)
      if (phase !== "waiting") value = 0
      phase = "waiting"
      since = last = performance.now()
      element.dataset.on = ""
      paint()
      frame = requestAnimationFrame(tick)
    }
    const click = (event: MouseEvent) => {
      const href = destination(event)
      if (!href) return
      clearTimeout(push)
      start()
      // The menus of the landing and the app turn into each other (navMorph.ts).
      if (location.pathname === "/" || href.split(/[?#]/)[0] === "/") window.dispatchEvent(new Event("menu-leave"))
      if (location.pathname !== "/" || reduced.matches) return
      // Next's Link leaves prevented clicks alone, so the push waits for the dissolve.
      event.preventDefault()
      root().dataset.leaving = ""
      router.prefetch(href, { kind: "full" as PrefetchKind })
      push = window.setTimeout(() => router.push(href), LEAVE_MS)
    }
    changed.current = () => {
      clearTimeout(push)
      delete root().dataset.leaving
      root().dataset.arriving = ""
      window.dispatchEvent(new Event("menu-stay"))
      if (phase !== "waiting") return
      phase = "arriving"
      since = performance.now()
    }
    window.addEventListener("click", click, true)
    return () => {
      window.removeEventListener("click", click, true)
      cancelAnimationFrame(frame)
      clearTimeout(push)
      stop()
    }
  }, [router])

  const previous = useRef(pathname)
  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    changed.current()
  }, [pathname])

  return <div ref={bar} className="route-bar" aria-hidden="true" />
}

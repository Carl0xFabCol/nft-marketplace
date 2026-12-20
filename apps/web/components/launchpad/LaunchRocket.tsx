"use client"

import { useEffect, useRef } from "react"
import rocket from "./rocket.png"

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const axis = rocket.width / 2
const engine = 1035

// Sample the original upright rocket once. In flight coordinates the nozzles
// are at x = 0 and the nose points along the positive x axis.
function makeHull(source: HTMLImageElement) {
  const mask = document.createElement("canvas")
  mask.width = rocket.width
  mask.height = rocket.height
  const ink = mask.getContext("2d")!
  ink.drawImage(source, 0, 0)
  const pixels = ink.getImageData(0, 0, mask.width, mask.height).data
  const brightness = (i: number) =>
    (pixels[i] * .34 + pixels[i + 1] * .55 + pixels[i + 2] * .11) / 255

  const hull = document.createElement("canvas")
  hull.width = rocket.height
  hull.height = rocket.width
  const dots = hull.getContext("2d")!
  const flecks = []
  const stride = mask.width * 4
  for (let row = 5; row < mask.height - 5; row += 5) {
    for (let col = 5 + row % 2 * 2.5; col < mask.width - 5; col += 5) {
      const i = row * stride + Math.round(col) * 4
      if (pixels[i + 3] < 128) continue
      const light = brightness(i)
      const neighbours = [i - 20, i + 20, i - stride * 5, i + stride * 5]
      const rim = neighbours.some(j => pixels[j + 3] < 128)
      const average = neighbours.reduce((sum, j) => sum + brightness(j), 0) / 4
      const tone = rim ? .94 : clamp(light * 1.62 + (light - average) * 2.2 + (Math.random() - .5) * .22)
      const size = 1.25 + 4.15 * tone
      const x = rocket.height - row
      dots.fillStyle = tone > .83 ? "#c0ffed" : "#86efd3"
      dots.globalAlpha = .43 + tone * .57
      dots.fillRect(x - size / 2, col - size / 2, size, size)
      if (Math.random() < .13) {
        flecks.push({ x: engine - row, y: col - axis, size, phase: Math.random() * Math.PI * 2 })
      }
    }
  }
  return { hull, flecks }
}

function makeJet(y: number, count: number) {
  return Array.from({ length: count }, () => ({
    y, phase: Math.random(), speed: .64 + Math.random() * .94,
    radius: (Math.random() + Math.random() - 1) * 36,
    size: 2 + Math.random() * 5, length: .3 + Math.random() * .7,
  }))
}

export function LaunchRocket() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const banner = canvas?.parentElement
    const ctx = canvas?.getContext("2d")
    if (!canvas || !banner || !ctx) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    const mobile = window.matchMedia("(max-width: 720px)")
    const image = new Image()
    const jets = [...makeJet(-70, 680), ...makeJet(0, 220), ...makeJet(82, 680)]
    const wake = [...makeJet(-70, 840), ...makeJet(82, 840)]
    let body: ReturnType<typeof makeHull> | undefined
    let last = 0, frame = 0, time = 0, flow = 0, boost = 0
    let visible = false, hovered = false
    let pointerX = 0, pointerY = 0

    const draw = (now: number) => {
      if (!body) return
      const animate = !reduced.matches
      if (animate) frame = requestAnimationFrame(draw)
      const dt = last ? Math.min(.1, (now - last) / 1000) : 0
      if (last && dt < .032) return
      last = now
      boost = animate ? boost + (Number(hovered) - boost) * (1 - Math.exp(-dt * 6)) : 0
      time += dt
      flow += dt * (1 + boost * .65)
      const scale = Math.min(canvas.width * (mobile.matches ? .98 : .56) / 1590, canvas.height / 660)
      const center = canvas.width * (mobile.matches ? .5 : .705)
      const pitch = -.083 + .018 * Math.sin(time * .92)
      ctx.resetTransform()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.translate(center, canvas.height / 2)
      ctx.scale(scale, scale)
      ctx.translate(8 * Math.sin(time * .8) + boost * 15, 13 * Math.sin(time * 1.32))
      ctx.rotate(pitch)
      ctx.translate(-244, 0)

      // Extend the jets past the left clip edge. The wake straightens as it
      // leaves the angled engines, losing brightness behind the copy.
      const reach = center / scale - 244 + 85
      ctx.fillStyle = "#90f9dc"
      for (const grain of wake) {
        const distance = (grain.phase * reach + flow * grain.speed * 630) % reach
        const age = distance / reach
        const spread = 1 + 4.5 * Math.sqrt(age)
        const bend = pitch * distance * clamp(distance / 570)
        const ripple = Math.sin(time * 2.2 - distance * .009 + grain.y) * 24 * age
        const y = grain.y + grain.radius * spread + bend + ripple
        const dim = mobile.matches ? 1 : 1 - .63 * clamp((age - .25) / .33)
        ctx.globalAlpha = dim * (.36 + grain.length * .48) * (1 - age * .28)
        const size = grain.size * (.86 - .33 * age)
        const streak = grain.length > .88 ? 6 + boost * 3 : 1.4
        ctx.fillRect(-distance, y, size * streak, size)
      }
      ctx.globalAlpha = 1

      // Soft light at the mouths of the engines, behind the fins.
      for (const y of [-70, 82]) {
        ctx.save()
        ctx.translate(0, y)
        ctx.scale(2.4 + boost, 1)
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 58)
        glow.addColorStop(0, "#baffef")
        glow.addColorStop(.28, "#6bffda80")
        glow.addColorStop(1, "#59eeca00")
        ctx.fillStyle = glow
        ctx.fillRect(-58, -58, 68, 116)
        ctx.restore()
      }
      for (const jet of jets) {
        const age = (jet.phase + flow * jet.speed) % 1
        const central = jet.y === 0
        const length = (central ? 305 : 442) + boost * 106
        const x = 4 - length * jet.length * age
        const ripple = Math.sin(time * 6 - age * 10 + jet.y) * 13 * age
        const y = jet.y + jet.radius * (1 + age * (2.15 + boost)) + ripple
        const size = jet.size * (1 - age * .62)
        ctx.globalAlpha = (1 - age) ** 1.3 * (central ? .52 : 1)
        ctx.fillStyle = age < .24 ? "#d9fff3" : "#84f8d7"
        ctx.fillRect(x, y, size * (jet.speed + .5 + boost * .9), size)
      }
      ctx.globalAlpha = 1
      ctx.drawImage(body.hull, engine - rocket.height, -axis)

      if (boost > .005) {
        const mouse = ctx.getTransform().inverse().transformPoint({ x: pointerX, y: pointerY })
        for (const grain of body.flecks) {
          const dx = mouse.x - grain.x, dy = mouse.y - grain.y
          const force = boost * clamp(1 - (dx * dx + dy * dy) / 47000) ** 2
          if (force < .01) continue
          const angle = grain.phase + time * .85
          const r = grain.size * 1.35
          ctx.globalAlpha = Math.min(1, force * 3)
          ctx.fillStyle = "#091e1c"
          ctx.fillRect(grain.x - r / 2, grain.y - r / 2, r, r)
          ctx.fillStyle = "#afffe5"
          ctx.fillRect(grain.x - force * (80 + 110 * Math.cos(angle)),
            grain.y + force * 140 * Math.sin(angle), r, r)
        }
        ctx.globalAlpha = 1
      }
    }
    const refresh = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!visible || document.hidden || !body) return
      const ratio = Math.min(window.devicePixelRatio, 2)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      draw(performance.now())
    }
    const move = (event: PointerEvent) => {
      if (reduced.matches) return
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left, y = event.clientY - rect.top
      hovered = x >= (mobile.matches ? 0 : rect.width * .42) && x <= rect.width && y >= 0 && y <= rect.height
      if (hovered) {
        pointerX = x * canvas.width / rect.width
        pointerY = y * canvas.height / rect.height
      }
    }
    const leave = () => { hovered = false }
    const sizes = new ResizeObserver(refresh)
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      refresh()
    })
    image.onload = () => {
      body = makeHull(image)
      refresh()
    }
    image.src = rocket.src
    sizes.observe(canvas)
    view.observe(canvas)
    banner.addEventListener("pointermove", move)
    banner.addEventListener("pointerdown", move)
    banner.addEventListener("pointerleave", leave)
    banner.addEventListener("pointercancel", leave)
    document.addEventListener("visibilitychange", refresh)
    canvas.addEventListener("contextrestored", refresh)
    reduced.addEventListener("change", refresh)
    return () => {
      image.onload = null
      cancelAnimationFrame(frame)
      sizes.disconnect()
      view.disconnect()
      banner.removeEventListener("pointermove", move)
      banner.removeEventListener("pointerdown", move)
      banner.removeEventListener("pointerleave", leave)
      banner.removeEventListener("pointercancel", leave)
      document.removeEventListener("visibilitychange", refresh)
      canvas.removeEventListener("contextrestored", refresh)
      reduced.removeEventListener("change", refresh)
    }
  }, [])
  return <canvas className="launch-rocket" ref={ref} aria-hidden="true" />
}

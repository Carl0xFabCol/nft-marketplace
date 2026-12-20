"use client"

import { useEffect, useRef } from "react"
import { cardHeight, cardWidth, corner, makeFaces } from "./cardFaces"

const delay = .16
const flight = 1.05
const smooth = (n: number) => {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}

function createDeck(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const faces = makeFaces()
  const duration = flight + delay * (faces.length - 1)
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
  const outline = new Path2D()
  outline.roundRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, corner)
  const trim = new Path2D()
  trim.roundRect(-135, -193, 270, 386, corner - 4)
  let target = 0, progress = 0, seconds = 0
  let frame = 0, last = 0, visible = true
  let mouseX = 0, mouseY = 0, hover = 0
  let px = 0, py = 0, strength = 0
  let scale = 1

  function drawCard(index: number, dt: number) {
    const { texture, grains, hoverGrains } = faces[index]
    // One reversible playhead controls the stagger, lift and landing.
    const t = smooth((progress - index * delay) / flight)
    const stacked = 1 - t
    const arc = 4 * t * stacked
    const column = index % 3 - 1
    const row = index < 3 ? -1 : 1
    const gridX = column * 180, gridY = row * 116
    const near = strength * smooth(1 - Math.hypot(px - gridX, py - gridY) / 160)
    const size = 1.04 * stacked + (.515 + near * .028) * t
    const float = Math.sin(seconds * .92)
    const pitch = stacked * (.65 + float * .044 - py * .00048 * strength) + arc * .12
    const yaw = stacked * (-.62 + .091 * Math.sin(seconds * .68) + px * .00065 * strength)
      + arc * column * .59
    const roll = stacked * (.61 + .036 * Math.sin(seconds * .73) - index * .014)
      + arc * (column * .18 - .14)

    // Orthographic projection of the local X, Y and thickness axes after
    // yaw, pitch and roll. The paper edges use the same axes as the print.
    const c = Math.cos(roll), s = Math.sin(roll)
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    const cx = Math.cos(pitch), sx = Math.sin(pitch)
    const ux = (c * cy - s * sx * sy) * size
    const uy = (s * cy + c * sx * sy) * size
    const vx = -s * cx * size, vy = c * cx * size
    const zx = c * sy + s * sx * cy, zy = s * sy - c * sx * cy
    const z = (34 - index * 12) * stacked + 18 * arc
    const x = t * gridX + z * zx + arc * column * 27
    const y = t * gridY + z * zy + stacked * (8 * float + 5) + (row < 0 ? 8 : -25) * arc - t * near * 6
    ctx.save()
    ctx.translate(x, y)
    const sheets = Math.ceil(6 * stacked)
    for (let sheet = sheets; sheet > 0; sheet--) {
      ctx.save()
      ctx.translate(-2 * sheet * zx, -2 * sheet * zy)
      ctx.transform(ux, uy, vx, vy, 0, 0)
      ctx.fillStyle = "#06201e"
      ctx.fill(outline)
      ctx.strokeStyle = sheet % 3 ? "#609c8d" : "#b2ffeb"
      ctx.lineWidth = 1.35
      ctx.stroke(outline)
      ctx.restore()
    }

    ctx.save()
    ctx.transform(ux, uy, vx, vy, 0, 0)
    ctx.fillStyle = "#041514"
    ctx.fill(outline)
    ctx.strokeStyle = "#88decb"
    ctx.lineWidth = 2.4
    ctx.stroke(outline)
    // The top card conceals the print of the cards below it in the stack.
    const exposed = index === 0 || progress > (index - 1) * delay
    if (exposed) {
      ctx.globalAlpha = 1 - .38 * arc
      ctx.drawImage(texture, -140, -198, cardWidth, cardHeight)
      ctx.globalAlpha = 1
    }
    ctx.strokeStyle = "#a3fbe8"
    ctx.lineWidth = 1.6
    ctx.stroke(trim)
    ctx.restore()

    if (exposed) {
      const radius = 72 + 66 * stacked
      const cursorX = px - x, cursorY = py - y
      ctx.fillStyle = "#aaffea"
      for (const grain of grains) {
        const gx = ux * grain.x + vx * grain.y
        const gy = uy * grain.x + vy * grain.y
        const breeze = strength > .001 ? strength * smooth(1 - Math.hypot(cursorX - gx, cursorY - gy) / radius) : 0
        const drift = reduced.matches ? 0 : stacked * smooth((grain.x - 60) / 80)
          * (.5 + .5 * Math.sin(grain.phase + seconds * 1.15)) ** 3
        const cloud = grain.distance * (drift * 135 + arc * 118) + Math.sqrt(grain.distance) * breeze * radius
        const angle = grain.phase + seconds * .7
        const dx = cloud * (.77 + arc * column * .64 + .31 * Math.cos(angle))
        const dy = cloud * (grain.slope * 1.5 + .35 * Math.sin(angle) - .22)
        const r = grain.size * size * (1 + Math.min(1, cloud / 38) * .48)
        ctx.globalAlpha = Math.max(0, 1 - Math.floor(cloud / 20) / 8)
        ctx.fillRect(gx + dx - r / 2, gy + dy - r / 2, r, r)
      }

      // The grains lift quickly, then settle more slowly along the cursor's path.
      if (strength > .001) {
        const rise = 1 - Math.exp(-dt * 22)
        const fall = 1 - Math.exp(-dt * 5.5)
        for (const grain of hoverGrains) {
          const gx = ux * grain.x + vx * grain.y
          const gy = uy * grain.x + vy * grain.y
          const dx = gx - cursorX, dy = gy - cursorY
          const force = strength * smooth(1 - (dx * dx + dy * dy) / (radius * radius))
          grain.lift += (force - grain.lift) * (force > grain.lift ? rise : fall)
          if (grain.lift < .01) continue
          const angle = grain.phase + seconds * .85 + grain.lift * .8
          const distance = radius * grain.reach * grain.lift
          const offsetX = distance * (.4 + .68 * Math.cos(angle))
          const offsetY = distance * (-.22 + .74 * Math.sin(angle))
          const r = Math.max(1, grain.size * size) * (1 + .55 * grain.lift)
          ctx.globalAlpha = Math.min(1, grain.lift * 3)
          ctx.fillStyle = "#041514"
          ctx.fillRect(gx - r / 2, gy - r / 2, r, r)
          ctx.fillStyle = "#bcffed"
          ctx.fillRect(gx + offsetX - r / 2, gy + offsetY - r / 2, r, r)
        }
      }
    }
    ctx.restore()
  }

  function requestDraw() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw)
  }

  function draw(now: number) {
    frame = 0
    const dt = last ? (now - last) / 1000 : 0
    if (last && dt < .032 && progress === target && !hover && !reduced.matches) {
      requestDraw()
      return
    }
    last = now
    if (reduced.matches) {
      progress = target
      strength = seconds = 0
    } else {
      seconds += dt
      progress = target > progress ? Math.min(target, progress + dt) : Math.max(target, progress - dt)
      const ease = 1 - Math.exp(-dt * 16)
      px += (mouseX - px) * ease
      py += (mouseY - py) * ease
      strength += (hover - strength) * (hover ? ease : 1 - Math.exp(-dt * 7))
    }
    ctx.resetTransform()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.scale(scale, scale)
    for (let i = faces.length - 1; i >= 0; i--) drawCard(i, dt)
    if (!reduced.matches && (progress !== target || progress === 0 || hover || strength > .001)) {
      requestDraw()
    } else last = 0
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const { width, height } = canvas.getBoundingClientRect()
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    scale = Math.min(canvas.width / 622, canvas.height / 492)
    requestDraw()
  }
  function move(event: PointerEvent) {
    if (reduced.matches || event.pointerType === "touch") return
    const rect = canvas.getBoundingClientRect()
    mouseX = ((event.clientX - rect.left) / rect.width - .5) * canvas.width / scale
    mouseY = ((event.clientY - rect.top) / rect.height - .5) * canvas.height / scale
    if (strength < .001) {
      px = mouseX
      py = mouseY
    }
    hover = 1
    requestDraw()
  }
  function leave() {
    hover = 0
    requestDraw()
  }
  function sync() {
    cancelAnimationFrame(frame)
    last = frame = 0
    leave()
  }
  const sizes = new ResizeObserver(resize)
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  sizes.observe(canvas)
  view.observe(canvas)
  canvas.addEventListener("pointermove", move)
  canvas.addEventListener("pointerleave", leave)
  canvas.addEventListener("contextrestored", resize)
  document.addEventListener("visibilitychange", sync)
  reduced.addEventListener("change", sync)
  return {
    deal(value: boolean) {
      target = value ? duration : 0
      last = 0
      requestDraw()
    },
    destroy() {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      view.disconnect()
      canvas.removeEventListener("pointermove", move)
      canvas.removeEventListener("pointerleave", leave)
      canvas.removeEventListener("contextrestored", resize)
      document.removeEventListener("visibilitychange", sync)
      reduced.removeEventListener("change", sync)
    },
  }
}

export function CardDeck({ dealt, onToggle }: { dealt: boolean; onToggle: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const deck = useRef<ReturnType<typeof createDeck> | null>(null)
  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext("2d")
    if (!element || !ctx) return
    const scene = createDeck(element, ctx)
    deck.current = scene
    return () => {
      scene.destroy()
      deck.current = null
    }
  }, [])
  useEffect(() => deck.current?.deal(dealt), [dealt])
  return (
    <button className="deck-art" onClick={onToggle} aria-label={dealt ? "Stack cards" : "Deal six cards"}>
      <canvas ref={canvas} aria-hidden="true" />
    </button>
  )
}

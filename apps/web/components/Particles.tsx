"use client"

import { useEffect, useRef } from "react"
import { drawCreature, type Creature } from "./creatures"

const glyphs = " .:;=+*o#@"
const travel = 1.05
const stagger = .45

function sampleGrid(width: number, height: number, creature: Creature, ascii: boolean) {
  const scale = Math.min(width / 640, height / 420)
  const pitch = Math.max(ascii ? 6.6 : 3.7, scale * (ascii ? 7.8 : 5))
  const cols = Math.floor(width / pitch)
  const rows = Math.floor(height / pitch)
  const map = document.createElement("canvas")
  map.width = cols
  map.height = rows
  const ink = map.getContext("2d", { willReadFrequently: true })!
  ink.translate(cols / 2, rows / 2)
  ink.scale(scale / pitch, scale / pitch)
  ink.translate(-320, -210)
  drawCreature(ink, creature)
  const pixels = ink.getImageData(0, 0, cols, rows).data
  const points = []
  for (let i = 0; i < cols * rows; i++) {
    const density = pixels[i * 4] * pixels[i * 4 + 3] / 65025
    if (density < .055) continue
    const x = width / 2 + (i % cols + .5 - cols / 2) * pitch
    const y = height / 2 + (Math.floor(i / cols) + .5 - rows / 2) * pitch
    // Keep motion in the same 640 × 420 space as the original paths.
    const bodyX = 320 + (x - width / 2) / scale
    const bodyY = 210 + (y - height / 2) / scale
    const tone = Math.sqrt(density) * .96
    points.push({ x, y, bodyX, bodyY, tone, dx: 0, dy: 0,
      liveX: x, liveY: y, liveTone: tone, opacity: 1 })
  }
  return { pitch, points, scale, creature, ascii, width, height }
}

type Grid = ReturnType<typeof sampleGrid>
type Dot = Grid["points"][number]

// Match nearby regions by splitting both clouds into halves along alternating axes.
// This keeps neighbouring dots together even when the silhouettes differ in size.
function spatialOrder(dots: Dot[], axis: "liveX" | "liveY" = "liveX"): Dot[] {
  dots.sort((a, b) => a[axis] - b[axis])
  if (dots.length <= 8) return dots
  const mid = Math.floor(dots.length / 2)
  const next = axis === "liveX" ? "liveY" : "liveX"
  return spatialOrder(dots.slice(0, mid), next).concat(spatialOrder(dots.slice(mid), next))
}

function planMorph(previous: Grid, grid: Grid) {
  const sources = spatialOrder(previous.points.filter(p => p.opacity > 0))
  const targets = spatialOrder(grid.points.slice())
  if (!sources.length || !targets.length) return
  const count = Math.max(sources.length, targets.length)
  const paths = new Map<Dot, { from: Dot; delay: number; bend: number; fade: boolean }>()
  for (let i = 0; i < count; i++) {
    const a = Math.floor(i * sources.length / count)
    const b = Math.floor(i * targets.length / count)
    // A sparse figure can split one dot into several, or merge several into one.
    const split = a === Math.floor((i - 1) * sources.length / count)
    const fade = b === Math.floor((i - 1) * targets.length / count)
    const from = split ? { ...sources[a], opacity: 0 } : sources[a]
    const to = fade ? { ...targets[b] } : targets[b]
    if (fade) grid.points.push(to)
    const delay = stagger * (.72 * from.liveX / grid.width + .28 * Math.random())
    const bend = .17 * Math.sin(from.liveY / grid.height * 6 + from.liveX / grid.width * 3)
    paths.set(to, { from, delay, bend, fade })
  }
  return { paths, size: targets.length }
}

export function Particles({ creature, ascii = false }: { creature: Creature; ascii?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const previous = useRef<Grid | null>(null)
  useEffect(() => {
    const canvas = ref.current
    const area = canvas?.parentElement
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx || !area) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let grid: Grid
    let morph: ReturnType<typeof planMorph>
    let pointer: { x: number; y: number } | null = null
    let frame = 0
    let last = 0
    let visible = false
    let seconds = 0
    let radius = 0

    const draw = (time: number) => {
      frame = 0
      if (!grid) return
      const animate = !reduced.matches
      if (animate && visible && !document.hidden) {
        frame = requestAnimationFrame(draw)
        if (!morph && last && time - last < 1000 / 30 - 1) return
      }
      const { points, pitch, scale } = grid
      const dt = last ? Math.min(66, time - last) : 0
      last = time
      if (animate) seconds += dt / 1000
      if (morph && (!animate || seconds >= travel + stagger)) {
        grid.points.length = morph.size
        morph = undefined
      }
      const mix = animate ? 1 - Math.exp(-dt / (pointer ? 105 : 180)) : 1
      const drift = Math.sin(seconds * .86)
      const pulse = Math.sin(seconds * 1.65)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      for (const point of points) {
        const { bodyX, bodyY } = point
        let x = point.x, y = point.y
        if (animate) {
          if (creature === "jelly") {
            // Contract the bell across its tilted axis. The filaments lag behind.
            const across = .85 * (bodyX - 253) - .53 * (bodyY - 152)
            const along = .53 * (bodyX - 253) + .85 * (bodyY - 152)
            const trail = Math.max(0, along - 46) / 220
            const sway = -across * .055 * pulse + trail * 19 * Math.sin(seconds * 1.65 - trail * 3)
            const rise = 10 * Math.cos(seconds * 1.65) + 5 * drift
            x += scale * (.85 * sway + .53 * rise)
            y += scale * (-.53 * sway + .85 * rise)
          } else {
            // A travelling wave grows towards the tail, faster for the koi.
            const koi = creature === "koi"
            const spine = bodyX / 640
            const stroke = Math.sin(seconds * (koi ? 2.45 : 1.16) - spine * (koi ? 5 : 3.8))
            const tail = spine ** 3 * stroke
            x += scale * (5 * drift + (210 - bodyY) * tail * .055)
            y += scale * ((koi ? 5 : 8) * drift + (koi ? 20 : 26) * tail)
          }
        }
        const path = morph?.paths.get(point)
        if (path) {
          const { from, delay, bend, fade } = path
          const t = Math.max(0, Math.min(1, (seconds - delay) / travel))
          const ease = t * t * (3 - 2 * t)
          const arc = bend * 4 * ease * (1 - ease)
          const vx = x - from.liveX, vy = y - from.liveY
          x = from.liveX + vx * ease - vy * arc
          y = from.liveY + vy * ease + vx * arc
          point.liveTone = from.liveTone + (point.tone - from.liveTone) * ease
          point.opacity = from.opacity + ((fade ? 0 : 1) - from.opacity) * ease
        } else {
          point.liveTone = point.tone
          point.opacity = 1
        }
        let dx = 0, dy = 0
        if (pointer) {
          const u = (x - pointer.x) / radius
          const v = (y - pointer.y) / radius
          const d2 = u * u + v * v
          if (d2 < 1) {
            const force = radius * .22 * (1 - d2) ** 3
            dx = u * force
            dy = v * force
          }
        }
        point.dx += (dx - point.dx) * mix
        point.dy += (dy - point.dy) * mix
        const glow = (Math.abs(point.dx) + Math.abs(point.dy)) / radius
        const tone = Math.min(1, point.liveTone + glow)
        point.liveX = x + point.dx
        point.liveY = y + point.dy
        ctx.globalAlpha = (.23 + .66 * tone) * point.opacity
        if (ascii) {
          ctx.fillText(glyphs[Math.max(1, Math.round(tone * (glyphs.length - 1)))], point.liveX, point.liveY)
        } else {
          ctx.beginPath()
          ctx.arc(point.liveX, point.liveY, pitch * (.12 + .275 * tone), 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    const leave = () => {
      pointer = null
    }
    const move = (event: PointerEvent) => {
      if (reduced.matches) return
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
        if (pointer) leave()
        return
      }
      pointer = { x, y }
    }
    // A background tab can lose its canvas backing store without resizing.
    const render = () => {
      if (ctx.isContextLost?.()) return
      const { width, height } = canvas.getBoundingClientRect()
      if (width < 7 || height < 7) return
      cancelAnimationFrame(frame)
      last = 0
      pointer = null
      const ratio = Math.min(window.devicePixelRatio, 2)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = "#90e5d0"
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      grid = sampleGrid(width, height, creature, ascii)
      const source = previous.current
      previous.current = null
      morph = source && source.creature !== creature && source.ascii === ascii &&
        source.width === width && source.height === height && !reduced.matches
        ? planMorph(source, grid) : undefined
      ctx.font = `${grid.pitch * 1.13}px monospace`
      radius = Math.max(50, Math.min(140, width * .205))
      draw(performance.now())
    }
    const resize = new ResizeObserver(render)
    const syncMotion = () => {
      cancelAnimationFrame(frame)
      last = 0
      pointer = null
      if (!document.hidden && visible) draw(performance.now())
    }
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      syncMotion()
    })
    viewport.observe(canvas)
    resize.observe(canvas)
    canvas.addEventListener("contextrestored", render)
    document.addEventListener("visibilitychange", syncMotion)
    area.addEventListener("pointerdown", move)
    area.addEventListener("pointermove", move)
    area.addEventListener("pointerleave", leave)
    area.addEventListener("pointercancel", leave)
    reduced.addEventListener("change", syncMotion)
    return () => {
      // Capture the last painted frame, including a partially completed transition.
      if (grid) previous.current = grid
      cancelAnimationFrame(frame)
      resize.disconnect()
      viewport.disconnect()
      canvas.removeEventListener("contextrestored", render)
      document.removeEventListener("visibilitychange", syncMotion)
      area.removeEventListener("pointerdown", move)
      area.removeEventListener("pointermove", move)
      area.removeEventListener("pointerleave", leave)
      area.removeEventListener("pointercancel", leave)
      reduced.removeEventListener("change", syncMotion)
    }
  }, [creature, ascii])
  return <canvas aria-hidden="true" className="particles" ref={ref} />
}

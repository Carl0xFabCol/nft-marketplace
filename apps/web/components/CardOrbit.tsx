"use client"

import { useEffect, useRef } from "react"
import { cardHeight, cardWidth, corner, makeFaces } from "./cardFaces"

const tau = Math.PI * 2

export function CardOrbit() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    const link = canvas?.parentElement
    if (!canvas || !ctx || !link) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    const cards = makeFaces({ looseInk: false }).map(({ texture }, index) => ({
      texture, index, angle: 0, depth: 0,
    }))
    const outline = new Path2D()
    outline.roundRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, corner)
    let frame = 0, last = 0, time = 0, intensity = 0
    let visible = false, hovered = false

    const drawCard = (card: typeof cards[number]) => {
      const { angle, depth, index, texture } = card
      const phase = time * 1.1 + index * 2.4
      const x = 89 * Math.cos(angle)
      const y = 140 + 73 * depth + Math.sin(phase) * 5
      const scale = .154 + depth * .025 + intensity * .008
      // Separate axial rotation from the orbit. Keep a thin edge at half turns.
      const yaw = time * .32 + index * .53 - 1.28
      const facing = reduced.matches ? .95 : Math.max(.035, Math.abs(Math.cos(yaw)))
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.cos(angle) * .22 + Math.sin(phase * .7) * .09)
      ctx.transform(scale * facing, scale * .18 * Math.sin(yaw), 0, scale, 0, 0)
      ctx.fillStyle = "#051c1b"
      ctx.fill(outline)
      ctx.globalAlpha = .87 + .13 * depth
      ctx.drawImage(texture, -cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight)
      ctx.strokeStyle = "#abffe6"
      ctx.lineWidth = 7
      ctx.stroke(outline)
      ctx.restore()
      ctx.fillStyle = "#a1ffe0"
      for (let i = 0; i < 52; i++) {
        const age = (time * .45 + i * .381) % 1
        const trail = angle - age * (.53 + intensity * .32)
        const dx = facing * scale * 135 * Math.sin(i * 9.1) + 89 * (Math.cos(trail) - Math.cos(angle))
        const dy = Math.cos(i * 4.7) * 170 * scale + 73 * (Math.sin(trail) - depth)
        ctx.globalAlpha = (1 - age) * .77
        ctx.fillRect(x + dx, y + dy, 1.5, 1.5)
      }
      ctx.globalAlpha = 1
    }

    const draw = (now: number) => {
      if (!reduced.matches && visible && !document.hidden) frame = requestAnimationFrame(draw)
      const dt = last ? (now - last) / 1000 : 0
      if (last && dt < .032) return
      last = now
      if (!reduced.matches) {
        time += dt
        intensity += (Number(hovered) - intensity) * (1 - Math.exp(-dt * 5))
      }
      const scale = Math.min(canvas.width / 250, canvas.height / 280)
      ctx.resetTransform()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.translate(canvas.width / 2, canvas.height / 2 - 140 * scale)
      ctx.scale(scale, scale)
      for (const card of cards) {
        card.angle = tau * (card.index / cards.length + time / 32) + .24
        card.depth = Math.sin(card.angle)
      }
      cards.sort((a, b) => a.depth - b.depth)
      cards.forEach(drawCard)
    }
    const refresh = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!visible || document.hidden) return
      const ratio = Math.min(2, window.devicePixelRatio)
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      draw(performance.now())
    }
    const resize = new ResizeObserver(refresh)
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      refresh()
    })
    const enter = () => { hovered = true }
    const leave = () => { hovered = false }
    view.observe(canvas)
    resize.observe(canvas)
    link.addEventListener("pointerenter", enter)
    link.addEventListener("pointerleave", leave)
    document.addEventListener("visibilitychange", refresh)
    canvas.addEventListener("contextrestored", refresh)
    reduced.addEventListener("change", refresh)
    return () => {
      cancelAnimationFrame(frame)
      view.disconnect()
      resize.disconnect()
      link.removeEventListener("pointerenter", enter)
      link.removeEventListener("pointerleave", leave)
      document.removeEventListener("visibilitychange", refresh)
      canvas.removeEventListener("contextrestored", refresh)
      reduced.removeEventListener("change", refresh)
    }
  }, [])
  return <canvas ref={ref} className="card-orbit" aria-hidden="true" />
}

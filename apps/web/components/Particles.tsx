"use client"

import { useEffect, useRef } from "react"

export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    const specks = Array.from({ length: 155 }, () => ({
      x: Math.random(), y: Math.random(), radius: .45 + Math.random() ** 3 * 1.65,
      phase: Math.random() * Math.PI * 2, speed: .4 + Math.random(),
    }))
    let frame = 0, last = 0, w = 0, h = 0
    let visible = false
    const resize = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * scale
      canvas.height = h * scale
      ctx.scale(scale, scale)
    })
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw)
      if (time - last < 32 || !h) return
      last = time
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = "#b4ffed"
      for (const point of specks) {
        const t = time * .00045 * point.speed + point.phase
        const x = point.x * w + Math.sin(t) * 16
        const y = h - ((point.y * h + time * .009 * point.speed) % h)
        ctx.globalAlpha = (.42 + .33 * Math.sin(t * 2)) * Math.min(1, y / 55, (h - y) / 55)
        ctx.beginPath()
        ctx.arc(x, y, point.radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    const update = () => {
      cancelAnimationFrame(frame)
      if (visible && !reduced.matches) frame = requestAnimationFrame(draw)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    observer.observe(canvas)
    resize.observe(canvas)
    reduced.addEventListener("change", update)
    return () => {
      cancelAnimationFrame(frame)
      reduced.removeEventListener("change", update)
      observer.disconnect()
      resize.disconnect()
    }
  }, [])
  return <canvas aria-hidden="true" className="particles" ref={ref} />
}

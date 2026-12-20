// Draw a monochrome density map in a 640 × 420 coordinate system. The canvas
// renderer samples it once per grid size, never per animation frame.
export type Creature = "whale" | "jelly" | "koi"

export function drawCreature(ctx: CanvasRenderingContext2D, creature: Creature) {
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  function shape(path: string, fill: string | CanvasGradient, edge = "#ddd", width = 4) {
    const outline = new Path2D(path)
    ctx.fillStyle = fill
    ctx.fill(outline)
    ctx.strokeStyle = edge
    ctx.lineWidth = width
    ctx.stroke(outline)
  }
  function line(path: string, color: string, width: number) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke(new Path2D(path))
  }
  function shade(x: number, y: number, dx: number, dy: number, ...colors: string[]) {
    const gradient = ctx.createLinearGradient(x, y, x + dx, y + dy)
    colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c))
    return gradient
  }
  function eye(x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = "#050505"
    ctx.fill()
    ctx.strokeStyle = "#eee"
    ctx.lineWidth = 6
    ctx.stroke()
  }
  if (creature === "whale") {
    // Far flipper, curved spine and raised flukes.
    shape("M166 201 Q161 263 116 307 Q181 289 216 245Z", "#434343", "#999")
    shape(`M35 104 C23 64 85 51 164 69 C265 90 327 155 381 201
      Q395 212 418 207 Q409 216 417 227 Q481 268 524 213
      C530 187 498 167 530 101 Q537 143 565 163 Q572 169 570 182
      Q583 173 597 178 Q615 186 628 176 Q602 222 549 226
      C470 365 260 334 136 238 Q58 179 35 104Z`,
      shade(267, 89, -65, 153, "#fff", "#888", "#383838", "#444"))
    shape("M36 109 C86 176 172 208 249 216 Q374 302 502 268 C414 355 221 313 136 238 Q58 179 36 109Z",
      shade(116, 166, 230, 129, "#fff", "#ccc", "#686868"), "#444", 3)
    line("M39 106 Q95 184 218 205", "#111", 9)
    line("M41 99 Q98 178 210 198", "#ccc", 5)
    for (let i = 0; i < 5; i++) {
      const x = 56 + i * 21
      line(`M${x} ${139 + i * 13} Q${x + 62} ${240 + i * 10} ${234 + i * 41} ${286 + 13 * Math.sin(i / 2)}`, "#222", 6)
    }
    eye(221, 189, 10)
    shape("M246 222 C297 223 335 321 420 385 Q328 373 258 285 Q230 252 246 222Z",
      shade(309, 313, 47, -38, "#ddd", "#424242", "#252525"), "#bfbfbf", 4)
    line("M252 247 Q301 326 377 366", "#777", 4)
    line("M435 249 Q511 275 547 212", "#999", 3)
    return
  }
  if (creature === "jelly") {
    // Bell and trailing filaments share a tilted axis.
    ctx.translate(253, 152)
    ctx.rotate(-.56)
    for (let i = -5; i <= 5; i++) {
      const x = 26 * i
      const end = 205 + 54 * Math.cos(i * 1.42)
      const wave = 39 * Math.sin(i * 2)
      line(`M${x} 12 C${x + wave} 117 ${x - wave} 118 ${x + 42} 179
        Q${x + 81} 211 ${x + 68 + wave} ${end}`, i % 2 ? "#e5e5e5" : "#aaa", i % 2 ? 5 : 8)
    }
    shape("M-166 21 C-156 -172 132 -196 166 21 Q0 104 -166 21Z",
      shade(0, -131, 0, 183, "#fff", "#737373", "#333", "#aaa"))
    for (const x of [-128, -67, 0, 67, 128]) {
      line(`M0 -120 Q${x} -111 ${x} 21`, "#ccc", 5)
    }
    shape("M-166 21 Q0 -42 166 21 Q0 113 -166 21Z", "#252525", "#ddd", 5)
    line("M-121 26 Q0 -12 121 26 Q0 77 -121 26Z", "#888", 6)
    return
  }

  // Koi fins and split, ribbon-like tail.
  const silk = shade(485, 48, 37, 260, "#ccc", "#333", "#888")
  shape("M392 220 C456 199 438 24 609 30 Q555 54 549 118 Q532 195 453 230 C511 222 526 284 614 247 Q559 342 397 245Z", silk)
  line("M443 208 Q501 179 523 95 M459 248 Q513 285 559 271", "#aaa", 4)
  shape("M174 176 Q221 56 391 93 Q309 117 312 195Z", silk, "#aaa")
  shape("M46 220 C117 117 241 100 398 193 Q425 208 465 198 L450 234 C351 263 231 371 74 266 Q49 248 46 220Z",
    shade(158, 136, 27, 159, "#ddd", "#555", "#999", "#444"))
  shape("M166 244 Q180 319 279 373 Q280 294 216 243Z", silk)
  line("M135 173 Q166 208 136 257 M46 222 Q16 216 17 264 M58 242 Q23 245 38 292", "#bbb", 4)
  for (let i = 0; i < 8; i++) {
    const x = 182 + i * 25
    for (let j = -1; j <= 1; j++) {
      const y = 201 + j * 25 + i * 2
      line(`M${x} ${y} q20 10 0 22`, "#252525", 5)
    }
  }
  eye(92, 209, 11)
}

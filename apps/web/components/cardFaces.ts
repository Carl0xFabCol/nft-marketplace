// Coordinates on the printed card, before rotation into the scene.
export const cardWidth = 280
export const cardHeight = 396
export const corner = 18

const suits = {
  spade: "M0 -88 C-17 -59 -75 -28 -75 13 C-75 56 -29 70 -6 33 Q-8 64 -33 77 L33 77 Q8 64 6 33 C29 70 75 56 75 13 C75 -28 17 -59 0 -88Z",
  heart: "M0 79 C-13 57 -83 10 -83 -33 C-83 -83 -23 -90 0 -47 C23 -90 83 -83 83 -33 C83 10 13 57 0 79Z",
  diamond: "M0 -90 L64 0 0 90 -64 0Z",
  club: "M-23 -17 A39 39 0 1 1 23 -17 A39 39 0 1 1 7 32 Q7 60 33 77 H-33 Q-7 60 -7 32 A39 39 0 1 1 -23 -17Z",
}

const cards = [
  ["A", "spade"], ["K", "heart"], ["Q", "diamond"],
  ["J", "club"], ["10", "spade"], ["9", "heart"],
] as const

function printFace(ctx: CanvasRenderingContext2D, index: number) {
  const [rank, suit] = cards[index]
  const symbol = new Path2D(suits[suit])
  const star = new Path2D("M0 -28 Q3 -3 23 0 Q3 3 0 28 Q-3 3 -23 0 Q-3 -3 0 -28Z")
  const paper = index % 2 ? "#111" : "#ccc"
  const ink = index % 2 ? "#fff" : "#000"
  const stamp = (path: Path2D, x: number, y: number, size: number, color = ink) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    ctx.fillStyle = color
    ctx.fill(path)
    ctx.restore()
  }
  ctx.translate(cardWidth / 2, cardHeight / 2)
  ctx.beginPath()
  ctx.roundRect(-140, -198, 280, 396, corner)
  ctx.clip()
  ctx.fillStyle = paper
  ctx.fillRect(-140, -198, 280, 396)
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(-131, -189, 262, 378, 12)
  ctx.stroke()
  for (let side = 0; side < 2; side++) {
    ctx.fillStyle = ink
    ctx.font = "bold 46px Georgia, serif"
    ctx.textAlign = "center"
    ctx.fillText(rank, -102, -140, 50)
    stamp(symbol, -102, -117, .185)
    stamp(star, 0, -149, .47)
    ctx.beginPath()
    ctx.moveTo(-64, -149)
    ctx.lineTo(-18, -149)
    ctx.moveTo(18, -149)
    ctx.lineTo(64, -149)
    ctx.stroke()
    ctx.rotate(Math.PI)
  }
  if (index < 4) {
    stamp(symbol, 0, 0, 1.16)
    stamp(star, 0, 0, 1.05, paper)
    if (index > 0) {
      stamp(new Path2D("M-26 -13 L-12 -3 0 -20 12 -3 26 -13 21 9 H-21Z"), 0, -114, .85)
    }
  } else {
    for (const x of [-48, 48]) {
      for (const y of [-96, -32, 32, 96]) stamp(symbol, x, y, y > 0 ? -.29 : .29)
    }
    if (rank === "9") stamp(symbol, 0, 0, .29)
    else {
      stamp(symbol, 0, -64, .29)
      stamp(symbol, 0, 64, -.29)
    }
  }
}

// Bake the stationary halftone once. Loose grains keep their original print
// coordinates so they can lift off the face and return to exactly the same spot.
export function makeFaces({ looseInk = true } = {}) {
  const mask = document.createElement("canvas")
  mask.width = cardWidth
  mask.height = cardHeight
  const ctx = mask.getContext("2d", { willReadFrequently: true })!
  return cards.map((_, index) => {
    ctx.clearRect(0, 0, cardWidth, cardHeight)
    ctx.save()
    printFace(ctx, index)
    ctx.restore()
    const data = ctx.getImageData(0, 0, cardWidth, cardHeight).data
    const texture = document.createElement("canvas")
    texture.width = cardWidth * 2
    texture.height = cardHeight * 2
    const dots = texture.getContext("2d")!
    dots.scale(2, 2)
    dots.fillStyle = "#a0ffe0"
    const grains = []
    const hoverGrains = []
    for (let row = 0; row < 198; row++) {
      const y = row * 2 + 1
      for (let col = 0; col < 140; col++) {
        const x = col * 2 + (row % 2)
        const offset = (y * cardWidth + x) * 4
        const tone = data[offset] / 255
        if (!data[offset + 3] || !tone) continue
        const edge = x / cardWidth
        const light = .95 - .32 * edge + .12 * Math.cos(y * .021 + x * .014)
        const size = (.38 + 1.74 * Math.sqrt(tone)) * (light + Math.random() * .28)
        if (looseInk && Math.random() < .014 + .35 * edge ** 7) {
          grains.push({ x: x - 140, y: y - 198, size, phase: Math.random() * Math.PI * 2,
            distance: Math.random() ** 2, slope: Math.random() - .5 })
        } else {
          dots.fillRect(x - size / 2, y - size / 2, size, size)
          // Keep the print intact at rest. Only animate this sample near the pointer.
          if (looseInk && Math.random() < .115) {
            hoverGrains.push({ x: x - 140, y: y - 198, size, lift: 0,
              phase: Math.random() * Math.PI * 2, reach: .35 + Math.random() * .85 })
          }
        }
      }
    }
    return { texture, grains, hoverGrains }
  })
}

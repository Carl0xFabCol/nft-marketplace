import { scramble, unscramble } from "@/lib/scramble"

/**
 * The menu of the landing turns into the menu of the app, and back: its letters turn
 * into random Greek ones when a link is clicked, and settle as the new words once the
 * other header is there.
 * The two headers never coexist, so copies of the words on <body> do the change while
 * both menus are invisible (see [data-morphing] in transition.css).
 */
const ARRIVE_MS = 1000
const GLIDE_MS = 700
const STEP_MS = 50

type Place = { x: number; y: number; size: number }
type Word = { copy: HTMLElement; text: string; from: string; place: Place; start: Place; color: string; link?: HTMLElement }

let layer: HTMLElement | null = null
let words: Word[] = []
let target: HTMLElement | null = null
// Whether the words are those of the landing: where they come from or, once they settle, where they go.
let side = false
let frame = 0

const linksOf = (nav: HTMLElement) => Array.from(nav.querySelectorAll<HTMLElement>("a"))
const ease = (t: number) => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
const mix = (from: number, to: number, part: number) => from + (to - from) * part

/** The app paints its links through the letters, so their own color says nothing. */
function colorOf(link: HTMLElement, landing: boolean) {
  if (landing) return getComputedStyle(link).color
  return link.hasAttribute("aria-current") ? "var(--accent)" : "var(--muted)"
}

/** Paints the copies like the menu of that side (see .nav-morph in transition.css). */
function dress(landing: boolean) {
  side = landing
  layer?.toggleAttribute("data-app", !landing)
}

/** Where the letters of a link are, or null if it is not on display. */
function placeOf(link: HTMLElement): Place | null {
  const range = document.createRange()
  range.selectNodeContents(link)
  const box = range.getBoundingClientRect()
  if (!box.width) return null
  const { fontSize, scale } = getComputedStyle(link)
  return { x: box.x, y: box.y + box.height / 2, size: parseFloat(fontSize) * (parseFloat(scale) || 1) }
}

/** The places of all the links, or null if the menu is folded, as on small screens. */
function placesOf(links: HTMLElement[]) {
  const places = links.map(placeOf).filter(place => place !== null)
  return places.length && places.length === links.length ? places : null
}

function addWord(text: string, place: Place, color: string) {
  const copy = document.createElement("span")
  copy.style.setProperty("--ink", color)
  layer?.append(copy)
  const word: Word = { copy, text, from: text, place, start: place, color }
  words.push(word)
  paint(word)
  return word
}

function paint({ copy, text, place }: Word) {
  if (copy.textContent !== text) copy.textContent = text
  copy.style.fontSize = `${place.size}px`
  copy.style.transform = `translate(${place.x}px, ${place.y}px) translateY(-50%)`
}

/** Runs `step` on every frame; `turn` marks the frames on which the letters change. */
function run(step: (elapsed: number, turn: boolean) => void) {
  cancelAnimationFrame(frame)
  let elapsed = 0, last: number | undefined, turned = -Infinity
  const tick = (now: number) => {
    // A page that blocks a frame as it mounts holds the words, instead of making them jump.
    elapsed += Math.min(STEP_MS, now - (last ?? now))
    last = now
    const turn = now - turned >= STEP_MS
    if (turn) turned = now
    frame = requestAnimationFrame(tick)
    step(elapsed, turn)
  }
  frame = requestAnimationFrame(tick)
}

/** Fetches the Greek letters ahead of the change, so that it does not start in another font. */
export function loadNavLetters() {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-greek")
  // Without them the change still works, in a fallback font.
  if (family) document.fonts.load(`500 15px ${family}`, "Ω").catch(() => {})
}

function cancelNavMorph() {
  cancelAnimationFrame(frame)
  layer?.remove()
  layer = target = null
  words = []
  delete document.documentElement.dataset.morphing
}

/** The page did not change sides after all. Words already settling carry on. */
export function stayNav() {
  if (!target) cancelNavMorph()
}

/** This header is on its way out: its words start to lose their letters. */
export function scrambleNav(nav: HTMLElement, landing: boolean) {
  if (layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
  // The unfolded menu of small screens closes on its own.
  if (nav.closest("[data-open=true]")) return
  const links = linksOf(nav)
  const places = placesOf(links)
  if (!places) return

  layer = document.createElement("div")
  layer.className = "nav-morph"
  layer.setAttribute("aria-hidden", "true")
  links.forEach((link, i) => addWord(link.textContent ?? "", places[i], colorOf(link, landing)))
  dress(landing)
  document.body.append(layer)
  document.documentElement.dataset.morphing = ""
  run((_, turn) => {
    links.forEach((link, i) => {
      const word = words[i]
      // The page can still scroll under the copies.
      word.place = placeOf(link) ?? word.place
      if (turn) word.text = scramble(word.text)
      paint(word)
    })
  })
}

/** This header is in place: the letters settle as its words. */
export function settleNav(nav: HTMLElement, landing: boolean) {
  if (!layer || target === nav) return
  // The same side again, as when React mounts the header twice in development.
  if (side === landing) return cancelNavMorph()
  const links = linksOf(nav)
  if (!placesOf(links)) return cancelNavMorph()
  target = nav
  dress(landing)
  for (const word of words) word.link = undefined
  links.forEach((link, i) => {
    // A word without a counterpart on the other side grows after the last one, so that none cross.
    const last = words[words.length - 1]
    const x = last.copy.getBoundingClientRect().right + 2 * last.place.size
    const word = words[i] ?? addWord("", { ...last.place, x }, last.color)
    word.link = link
  })
  for (const word of words) {
    word.from = word.text
    // A menu scrolled out of sight comes in from just above the page.
    word.start = { ...word.place, y: Math.max(word.place.y, -word.place.size) }
    word.color = word.copy.style.getPropertyValue("--ink")
  }

  const lastLink = links[links.length - 1], lastWord = words[links.length - 1]
  run((elapsed, turn) => {
    const progress = Math.min(1, elapsed / ARRIVE_MS)
    const glide = ease(Math.min(1, elapsed / GLIDE_MS))
    if (progress === 1) return cancelNavMorph()
    for (const word of words) {
      const { start, link } = word
      let end = placeOf(link ?? lastLink)
      // A word on its way to nothing keeps its distance to the last one that stays.
      if (end && !link) end = { ...end, x: end.x + start.x - lastWord.start.x }
      // The menu went away or folded under the copies.
      if (!end) return cancelNavMorph()
      word.place = { x: mix(start.x, end.x, glide), y: mix(start.y, end.y, glide), size: mix(start.size, end.size, glide) }
      const color = link ? colorOf(link, landing) : word.color
      word.copy.style.setProperty("--ink", `color-mix(in srgb, ${color} ${glide * 100}%, ${word.color})`)
      if (turn) word.text = unscramble(word.text, word.from, link?.textContent ?? "", progress)
      paint(word)
    }
  })
}

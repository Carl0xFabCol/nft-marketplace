// Greek, without the letters that look Latin or are much narrower than the rest.
const SMALL = "αβγδεζηθκλμνξπρσςτυφχψω"
const CAPITAL = "ΓΔΘΛΞΠΣΦΨΩ"
// By this part of the way the word has its final length.
const SIZED = .6

const pick = (letters: string, random: () => number) => letters[Math.floor(random() * letters.length)]
const glyph = (index: number, random: () => number) => pick(index ? SMALL : CAPITAL, random)

/** One more step of a word losing its letters to random Greek ones. Spaces stay. */
export function scramble(word: string, random = Math.random) {
  return Array.from(word, (letter, i) => letter !== " " && random() < .2 ? glyph(i, random) : letter).join("")
}

/**
 * One more step of a scrambled word on its way to another, at `progress` from 0 to 1.
 * Letters come or go until the length is right, and settle from left to right.
 */
export function unscramble(word: string, from: string, to: string, progress: number, random = Math.random) {
  const length = Math.round(from.length + (to.length - from.length) * Math.min(1, progress / SIZED))
  return Array.from({ length }, (_, i) => {
    if (i < to.length && progress >= .3 + .7 * (i + 1) / to.length - 1e-9) return to[i]
    return i < word.length && random() < .5 ? word[i] : glyph(i, random)
  }).join("")
}

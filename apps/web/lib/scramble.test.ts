import { describe, expect, it } from "vitest"
import { scramble, unscramble } from "./scramble"

describe("scramble", () => {
  it("turns the letters Greek and keeps the length and the spaces", () => {
    let word = "How it works"
    for (let i = 0; i < 200; i++) word = scramble(word)
    expect(word).toMatch(/^[Α-Ω][α-ω]{2} [α-ω]{2} [α-ω]{5}$/)
  })
})

describe("unscramble", () => {
  it.each([["Marketplace", "Explore"], ["Launchpad", "Collections"], ["", "Faucet"]])("turns %j into %j", (from, to) => {
    let word = from
    const lengths: number[] = []
    for (let step = 0; step <= 20; step++) {
      word = unscramble(word, from, to, step / 20)
      lengths.push(word.length)
    }
    expect(word).toBe(to)
    expect(lengths[0]).toBe(from.length)
    expect(lengths).toEqual([...lengths].sort((a, b) => from.length < to.length ? a - b : b - a))
  })
})

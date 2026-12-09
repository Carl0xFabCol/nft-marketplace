import { describe, expect, it } from "vitest"
import { DEMO_MAX_SUPPLY, DEMO_PALETTES, demoMetadata, demoPalette, parseDemoTokenId } from "./demoMetadata"

describe("parseDemoTokenId", () => {
  it("accepts ids 1..DEMO_MAX_SUPPLY", () => {
    expect(parseDemoTokenId("1")).toBe(1)
    expect(parseDemoTokenId("42")).toBe(42)
    expect(parseDemoTokenId(String(DEMO_MAX_SUPPLY))).toBe(DEMO_MAX_SUPPLY)
  })

  it.each(["0", "-1", "01", "1.json", "+1", "1e3", "abc", "", " 1", String(DEMO_MAX_SUPPLY + 1), "999999"])("rejects %j", (raw) => {
    expect(parseDemoTokenId(raw)).toBeNull()
  })
})

describe("demoMetadata", () => {
  it("cycles through every palette, starting at token 1", () => {
    expect(DEMO_PALETTES.map((_, i) => demoPalette(i + 1))).toEqual([...DEMO_PALETTES])
    expect(demoPalette(DEMO_PALETTES.length + 1)).toBe(DEMO_PALETTES[0])
  })

  it("builds absolute URLs from the request origin", () => {
    const meta = demoMetadata(5, "https://demo.example")

    expect(meta.name).toMatch(/ Demo #5$/)
    expect(meta.image).toBe(`https://demo.example/demo-images/${demoPalette(5).toLowerCase()}.svg`)
    expect(meta.external_url).toBe("https://demo.example/launchpad")
    expect(meta.attributes).toEqual([
      { trait_type: "Palette", value: demoPalette(5) },
      { trait_type: "Edition", value: 5 },
    ])
  })
})

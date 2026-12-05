import { describe, expect, it } from "vitest"
import { sepolia } from "wagmi/chains"
import { CHAIN_ID, elysium, nativeCurrency } from "./chains"

describe("nativeCurrency", () => {
  it("reads the symbol from the app chain's config (Sepolia → ETH)", () => {
    expect(CHAIN_ID).toBe(sepolia.id)
    expect(nativeCurrency()).toEqual(sepolia.nativeCurrency)
    expect(nativeCurrency(sepolia.id).symbol).toBe("ETH")
  })

  it("falls back to the app chain for unsupported chain ids", () => {
    expect(nativeCurrency(1)).toEqual(sepolia.nativeCurrency)
    // Elysium is defined but not in SUPPORTED_CHAINS, so its HYPE is never shown.
    expect(nativeCurrency(elysium.id).symbol).toBe("ETH")
  })
})

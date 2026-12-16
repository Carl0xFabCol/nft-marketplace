import { describe, expect, it } from "vitest"
import { CHAIN_IDS, DEFAULT_CHAIN_ID, SUPPORTED_CHAIN_IDS, ZERO_ADDRESS } from "./constants"

describe("shared constants", () => {
  it("CHAIN_IDS exposes SEPOLIA, ELYSIUM, ELYSIUM_MAINNET and MAINNET", () => {
    expect(CHAIN_IDS.SEPOLIA).toBe(11155111)
    expect(CHAIN_IDS.ELYSIUM).toBe(99801)
    expect(CHAIN_IDS.ELYSIUM_MAINNET).toBe(99901)
    expect(CHAIN_IDS.MAINNET).toBe(1)
  })

  it("DEFAULT_CHAIN_ID is Sepolia (the product chain)", () => {
    expect(DEFAULT_CHAIN_ID).toBe(CHAIN_IDS.SEPOLIA)
    expect(SUPPORTED_CHAIN_IDS).toContain(DEFAULT_CHAIN_ID)
  })

  it("SUPPORTED_CHAIN_IDS includes Sepolia and both Elysium networks", () => {
    expect(SUPPORTED_CHAIN_IDS).toContain(CHAIN_IDS.SEPOLIA)
    expect(SUPPORTED_CHAIN_IDS).toContain(CHAIN_IDS.ELYSIUM)
    expect(SUPPORTED_CHAIN_IDS).toContain(CHAIN_IDS.ELYSIUM_MAINNET)
  })

  it("ZERO_ADDRESS is the null address", () => {
    expect(ZERO_ADDRESS).toBe("0x0000000000000000000000000000000000000000")
  })
})

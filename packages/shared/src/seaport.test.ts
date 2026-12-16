import { describe, expect, it } from "vitest"
import { CHAIN_IDS } from "./constants"
import { getSeaportChainConfig, SEAPORT_1_6_ADDRESS, SEAPORT_CHAINS, SEAPORT_NO_CONDUIT_KEY } from "./seaport"

const ADDRESS = /^0x[0-9a-fA-F]{40}$/

describe("seaport config", () => {
  it("uses the canonical Seaport 1.6 address", () => {
    expect(SEAPORT_1_6_ADDRESS).toBe("0x0000000000000068F116a894984e2DB1123eB395")
  })

  it("configures Elysium mainnet with Seaport and WHYPE", () => {
    const config = getSeaportChainConfig(CHAIN_IDS.ELYSIUM_MAINNET)
    expect(config.seaport).toBe(SEAPORT_1_6_ADDRESS)
    expect(config.wrappedNative).toMatch(ADDRESS)
    expect(config.wrappedNativeSymbol).toBe("WHYPE")
  })

  it("configures Sepolia as the Seaport testnet with WETH", () => {
    const config = getSeaportChainConfig(CHAIN_IDS.SEPOLIA)
    expect(config.seaport).toBe(SEAPORT_1_6_ADDRESS)
    expect(config.wrappedNative).toBe("0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9")
    expect(config.wrappedNativeSymbol).toBe("WETH")
  })

  it("does not configure Elysium testnet, where Seaport is not deployed", () => {
    expect(SEAPORT_CHAINS[CHAIN_IDS.ELYSIUM]).toBeUndefined()
    expect(() => getSeaportChainConfig(CHAIN_IDS.ELYSIUM)).toThrow(/not configured for chain 99801/)
  })

  it("has a zero conduit key", () => {
    expect(BigInt(SEAPORT_NO_CONDUIT_KEY)).toBe(0n)
    expect(SEAPORT_NO_CONDUIT_KEY).toHaveLength(66)
  })
})

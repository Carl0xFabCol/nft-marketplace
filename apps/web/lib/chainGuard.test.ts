import { describe, expect, it } from "vitest"
import { DEFAULT_CHAIN_ID } from "@marketplace/shared"
import { SUPPORTED_CHAINS } from "@/lib/chains"
import { assertWalletChain, ChainGuardError, isSupportedChainId, requireSupportedChainId } from "./chainGuard"

const SEPOLIA = 11155111
const ELYSIUM = 99801

describe("chainGuard", () => {
  it("pins the page to the default chain (Sepolia), never to the wallet's chain", () => {
    expect(SUPPORTED_CHAINS[0].id).toBe(SEPOLIA)
    expect(requireSupportedChainId(DEFAULT_CHAIN_ID)).toBe(SEPOLIA)
    expect(() => assertWalletChain(undefined, DEFAULT_CHAIN_ID)).toThrow(ChainGuardError)
  })

  it("rejects a write when the connected wallet is on another chain", () => {
    expect(() => assertWalletChain(ELYSIUM, SEPOLIA)).toThrow(/Wrong network/)
    expect(() => assertWalletChain(1, SEPOLIA)).toThrow(/Wrong network/)
  })

  it("allows a write when the wallet and page chains match", () => {
    expect(assertWalletChain(SEPOLIA, SEPOLIA)).toBe(SEPOLIA)
  })

  it("does not support Elysium as a web page chain (Sepolia-only since B1)", () => {
    expect(SUPPORTED_CHAINS.map((c) => c.id)).toEqual([SEPOLIA])
    expect(isSupportedChainId(ELYSIUM)).toBe(false)
    expect(() => assertWalletChain(ELYSIUM, ELYSIUM)).toThrow("unsupported chain")
  })

  it("fails closed for missing or unsupported page chains", () => {
    expect(isSupportedChainId(undefined)).toBe(false)
    expect(isSupportedChainId(1)).toBe(false)
    expect(() => requireSupportedChainId(undefined)).toThrow("unsupported chain")
    expect(() => requireSupportedChainId(1)).toThrow("unsupported chain")
    expect(() => assertWalletChain(ELYSIUM, 1)).toThrow("unsupported chain")
  })
})

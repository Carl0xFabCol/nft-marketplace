import { describe, expect, it, vi } from "vitest"
import { SESSION_MAX_AGE_MS } from "./authSession"
import { VAULT_KEY, clearVault, getEntry, readVault, removeEntry, saveSession, sessionWallet, vaultWallets, type SessionLike, type VaultStorage } from "./sessionVault"

const A = "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa"
const B = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB"
const NOW = Date.parse("2026-12-10T12:00:00Z")

function memoryStorage(): VaultStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

function session(wallet: string, token: string, signedInMsAgo = 60_000): SessionLike {
  return {
    access_token: `access-${token}`,
    refresh_token: `refresh-${token}`,
    user: { last_sign_in_at: new Date(NOW - signedInMsAgo).toISOString(), user_metadata: { wallet } },
  }
}

describe("sessionVault", () => {
  it("reads the wallet from user_metadata, lowercased, and rejects junk", () => {
    expect(sessionWallet(session(A, "1"))).toBe(A.toLowerCase())
    expect(sessionWallet(session("not-a-wallet", "1"))).toBeNull()
    expect(sessionWallet(null)).toBeNull()
  })

  it("keeps one entry per wallet, side by side", () => {
    const s = memoryStorage()
    saveSession(s, session(A, "a1"), NOW)
    saveSession(s, session(B, "b1"), NOW)
    expect(vaultWallets(s, NOW).sort()).toEqual([A.toLowerCase(), B.toLowerCase()].sort())
    expect(getEntry(s, A, NOW)?.refreshToken).toBe("refresh-a1")
    expect(getEntry(s, B.toLowerCase(), NOW)?.refreshToken).toBe("refresh-b1")
  })

  it("overwrites a wallet's entry with its latest (rotated) tokens", () => {
    const s = memoryStorage()
    saveSession(s, session(A, "a1"), NOW)
    saveSession(s, session(A, "a2"), NOW)
    expect(getEntry(s, A, NOW)?.refreshToken).toBe("refresh-a2")
    expect(vaultWallets(s, NOW)).toHaveLength(1)
  })

  it("never stores an expired login and prunes entries that expire later", () => {
    const s = memoryStorage()
    saveSession(s, session(A, "old", SESSION_MAX_AGE_MS + 1), NOW)
    expect(getEntry(s, A, NOW)).toBeNull()

    saveSession(s, session(B, "b1"), NOW)
    expect(getEntry(s, B, NOW + SESSION_MAX_AGE_MS)).toBeNull()
    expect(s.data.has(VAULT_KEY)).toBe(false)
  })

  it("removes one wallet or clears all", () => {
    const s = memoryStorage()
    saveSession(s, session(A, "a1"), NOW)
    saveSession(s, session(B, "b1"), NOW)
    const clock = vi.spyOn(Date, "now").mockReturnValue(NOW)
    try {
      removeEntry(s, A)
    } finally {
      clock.mockRestore()
    }
    expect(vaultWallets(s, NOW)).toEqual([B.toLowerCase()])
    clearVault(s)
    expect(vaultWallets(s, NOW)).toEqual([])
  })

  it("survives corrupt or tampered storage", () => {
    const s = memoryStorage()
    s.setItem(VAULT_KEY, "{not json")
    expect(readVault(s, NOW)).toEqual({})
    // An entry filed under another wallet's key is dropped.
    const forged = { wallet: B.toLowerCase(), accessToken: "x", refreshToken: "y", lastSignInAt: new Date(NOW).toISOString() }
    s.setItem(VAULT_KEY, JSON.stringify({ [A.toLowerCase()]: forged }))
    expect(readVault(s, NOW)).toEqual({})
  })

  it("degrades silently when storage throws", () => {
    const s: VaultStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded")
      },
      removeItem: () => {},
    }
    expect(() => saveSession(s, session(A, "a1"), NOW)).not.toThrow()
  })
})

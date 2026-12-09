import { describe, expect, it } from "vitest"
import { SESSION_MAX_AGE_MS, isSessionExpired, sessionExpiresAt } from "./authSession"

const SIGNED_IN = "2026-12-10T10:00:00.000Z"
const SIGNED_IN_MS = Date.parse(SIGNED_IN)

describe("sessionExpiresAt", () => {
  it("adds the max age to the sign-in time", () => {
    expect(sessionExpiresAt(SIGNED_IN)).toBe(SIGNED_IN_MS + SESSION_MAX_AGE_MS)
  })

  it("returns null for a missing or invalid timestamp", () => {
    expect(sessionExpiresAt(undefined)).toBeNull()
    expect(sessionExpiresAt(null)).toBeNull()
    expect(sessionExpiresAt("not a date")).toBeNull()
  })
})

describe("isSessionExpired", () => {
  it("is valid until the max age has passed", () => {
    expect(isSessionExpired(SIGNED_IN, SIGNED_IN_MS)).toBe(false)
    expect(isSessionExpired(SIGNED_IN, SIGNED_IN_MS + SESSION_MAX_AGE_MS - 1)).toBe(false)
  })

  it("is expired at and after the max age", () => {
    expect(isSessionExpired(SIGNED_IN, SIGNED_IN_MS + SESSION_MAX_AGE_MS)).toBe(true)
    expect(isSessionExpired(SIGNED_IN, SIGNED_IN_MS + SESSION_MAX_AGE_MS + 1)).toBe(true)
  })

  it("fails closed without a sign-in time", () => {
    expect(isSessionExpired(undefined, SIGNED_IN_MS)).toBe(true)
  })
})

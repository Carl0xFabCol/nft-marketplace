"use client"

import { useSyncExternalStore } from "react"
import { isAddress } from "viem"
import { listedToken, sameAddress, type Token } from "@/lib/uniswap/tokens"

const KEY = "hypermarket.recent-tokens"
const MOST = 6
const NONE: readonly Token[] = []
const listeners = new Set<() => void>()
let recent: readonly Token[] | undefined

/** What was stored may be from an older version of the app, or edited by hand. */
function isToken(value: unknown): value is Token {
  const { address, symbol, name, decimals } = (value ?? {}) as Partial<Token>
  return typeof address === "string" && isAddress(address) && typeof symbol === "string" && typeof name === "string" && Number.isInteger(decimals)
}

function read(): readonly Token[] {
  if (recent) return recent
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    recent = Array.isArray(stored) ? stored.filter(isToken).map((token) => listedToken(token.address) ?? token).slice(0, MOST) : NONE
  } catch {
    recent = NONE
  }
  return recent
}

/** Puts tokens at the front of the list. */
export function rememberTokens(tokens: readonly Token[]) {
  recent = [...tokens, ...read().filter((old) => !tokens.some((token) => sameAddress(token.address, old.address)))].slice(0, MOST)
  try {
    localStorage.setItem(KEY, JSON.stringify(recent))
  } catch {
    // Without storage it lasts until the page is reloaded.
  }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The tokens last chosen in this browser, newest first. */
export const useRecentTokens = () => useSyncExternalStore(subscribe, read, () => NONE)

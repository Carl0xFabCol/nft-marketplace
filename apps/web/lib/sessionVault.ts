// lib/sessionVault.ts
//
// One login per wallet, kept side by side in this browser, so switching the
// wallet account does not log out. Supabase holds a single active session
// (the auth cookies the server reads); the vault keeps the other wallets'
// tokens and AuthProvider swaps the active session on an account switch.
//
// Supabase rotates refresh tokens and treats the reuse of an old one as theft,
// so the vault must always hold each wallet's LATEST tokens: AuthProvider
// saves the active session on every auth event (sign-in, refresh, restore).
//
// Exposure: the active Supabase session already lives in JS-readable cookies;
// the vault keeps the same kind of tokens in localStorage. Every entry still
// obeys the 24h login lifetime (lib/authSession.ts), enforced here, in the
// browser and in the server guards.

import { isSessionExpired } from "./authSession"

export const VAULT_KEY = "hypermarket.sessionVault.v1"

export interface VaultEntry {
  wallet: string
  accessToken: string
  refreshToken: string
  /** Supabase user.last_sign_in_at: when the wallet signed the login message. */
  lastSignInAt: string
}

type Vault = Record<string, VaultEntry>

/** The subset of Storage the vault needs (lets tests pass a Map-backed fake). */
export type VaultStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** The minimal Supabase Session shape the vault reads. */
export interface SessionLike {
  access_token: string
  refresh_token: string
  user: { last_sign_in_at?: string | null; user_metadata?: Record<string, unknown> | null }
}

export function sessionWallet(session: SessionLike | null | undefined): string | null {
  const wallet = session?.user.user_metadata?.wallet
  return typeof wallet === "string" && /^0x[0-9a-fA-F]{40}$/.test(wallet) ? wallet.toLowerCase() : null
}

function isEntry(value: unknown): value is VaultEntry {
  const e = value as VaultEntry
  return !!e && typeof e.wallet === "string" && typeof e.accessToken === "string" && typeof e.refreshToken === "string" && typeof e.lastSignInAt === "string"
}

function writeVault(storage: VaultStorage, vault: Vault) {
  try {
    if (Object.keys(vault).length === 0) storage.removeItem(VAULT_KEY)
    else storage.setItem(VAULT_KEY, JSON.stringify(vault))
  } catch {
    // Storage full or blocked (private mode): multi-session degrades to single-session.
  }
}

/** All live entries; expired or malformed ones are dropped (and the pruned vault written back). */
export function readVault(storage: VaultStorage, now: number = Date.now()): Vault {
  let raw: unknown
  try {
    raw = JSON.parse(storage.getItem(VAULT_KEY) ?? "{}")
  } catch {
    raw = {}
  }
  const vault: Vault = {}
  let pruned = false
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  for (const [key, value] of Object.entries(source)) {
    if (isEntry(value) && value.wallet === key && !isSessionExpired(value.lastSignInAt, now)) vault[key] = value
    else pruned = true
  }
  if (pruned) writeVault(storage, vault)
  return vault
}

/** Save (or refresh) the tokens of `session` under its wallet. No-op without a wallet or a live sign-in time. */
export function saveSession(storage: VaultStorage, session: SessionLike, now: number = Date.now()): void {
  const wallet = sessionWallet(session)
  const lastSignInAt = session.user.last_sign_in_at
  if (!wallet || !lastSignInAt || isSessionExpired(lastSignInAt, now)) return
  const vault = readVault(storage, now)
  vault[wallet] = { wallet, accessToken: session.access_token, refreshToken: session.refresh_token, lastSignInAt }
  writeVault(storage, vault)
}

export function getEntry(storage: VaultStorage, wallet: string, now: number = Date.now()): VaultEntry | null {
  return readVault(storage, now)[wallet.toLowerCase()] ?? null
}

export function removeEntry(storage: VaultStorage, wallet: string): void {
  const vault = readVault(storage)
  const key = wallet.toLowerCase()
  if (!(key in vault)) return
  delete vault[key]
  writeVault(storage, vault)
}

export function clearVault(storage: VaultStorage): void {
  writeVault(storage, {})
}

/** Wallets with a live login in this browser. */
export function vaultWallets(storage: VaultStorage, now: number = Date.now()): string[] {
  return Object.keys(readVault(storage, now))
}

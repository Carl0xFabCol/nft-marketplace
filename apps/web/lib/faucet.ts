// Pure helpers for the testnet faucet page (Faucet.sol: 0.1 ETH per wallet per 7 days).

import { getFaucetAddress } from "@marketplace/contracts"
import type { Address } from "viem"

export type FaucetState = { status: "live"; address: Address } | { status: "not-deployed" }

export function faucetState(chainId: number): FaucetState {
  const address = getFaucetAddress(chainId)
  return address ? { status: "live", address } : { status: "not-deployed" }
}

/**
 * Milliseconds until `nextClaimAt` (contract seconds; 0 = never claimed),
 * clamped at 0. Null while either input is unknown.
 */
export function msUntilClaim(nextClaimAt: bigint | undefined, nowMs: number | null): number | null {
  if (nextClaimAt === undefined || nowMs === null) return null
  return Math.max(0, Number(nextClaimAt) * 1000 - nowMs)
}

/** "6d 23h", "4h 12m", "3m", or "now". */
export function formatCooldown(ms: number): string {
  if (ms <= 0) return "now"
  const minutes = Math.ceil(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

// Exact-wei price splits. The marketplace fee is configurable (basis points,
// decided off-chain per order); the creator royalty is optional.

import type { Address } from "viem"

export const BPS_DENOMINATOR = 10_000n
/** Hard ceiling for any configured marketplace fee (10 %). */
export const MAX_FEE_BPS = 1_000

export type FeeConfig = {
  /** Marketplace fee in basis points (100 = 1 %). */
  feeBps: number
  /** Where the fee goes (the Hypermarket Safe in production). */
  feeRecipient: Address
}

/** An optional creator royalty, as an exact amount for this price. */
export type Royalty = {
  recipient: Address
  amount: bigint
}

export type PriceSplit = {
  price: bigint
  fee: bigint
  royalty: bigint
  /** What the seller receives: price - fee - royalty. */
  sellerProceeds: bigint
}

export function assertFeeBps(feeBps: number): void {
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > MAX_FEE_BPS) {
    throw new RangeError(`feeBps must be an integer between 0 and ${MAX_FEE_BPS}, got ${feeBps}`)
  }
}

/** The fee for a price, rounded down (the seller never pays more than feeBps). */
export function feeFor(price: bigint, feeBps: number): bigint {
  assertFeeBps(feeBps)
  return (price * BigInt(feeBps)) / BPS_DENOMINATOR
}

export function splitPrice(price: bigint, feeBps: number, royalty?: Royalty | null): PriceSplit {
  if (price <= 0n) throw new RangeError("price must be positive")
  const fee = feeFor(price, feeBps)
  const royaltyAmount = royalty?.amount ?? 0n
  if (royaltyAmount < 0n) throw new RangeError("royalty must not be negative")
  const sellerProceeds = price - fee - royaltyAmount
  if (sellerProceeds <= 0n) throw new RangeError("fee plus royalty must leave the seller a positive amount")
  return { price, fee, royalty: royaltyAmount, sellerProceeds }
}

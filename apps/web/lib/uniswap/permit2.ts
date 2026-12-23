// lib/uniswap/permit2.ts
//
// Uniswap takes tokens through Permit2. A token is approved there once, and from then on a
// signature, which costs no gas, says which contract may take how much and until when.

import { erc20Abi, type Address, type Hex } from "viem"
import { permit2Abi, UNISWAP } from "./contracts"
import type { ChainReader } from "@/lib/tx"

export interface Spend {
  token: Address
  amount: bigint
}

export interface Permit {
  details: (Spend & { expiration: number; nonce: number })[]
  spender: Address
  sigDeadline: bigint
}

export interface SignedPermit {
  permit: Permit
  signature: Hex
}

const DETAILS = [
  { name: "token", type: "address" },
  { name: "amount", type: "uint160" },
  { name: "expiration", type: "uint48" },
  { name: "nonce", type: "uint48" },
] as const

const REST = [
  { name: "spender", type: "address" },
  { name: "sigDeadline", type: "uint256" },
] as const

/** PermitBatch, as an argument of a call. */
export const permitAbi = { type: "tuple", components: [{ name: "details", type: "tuple[]", components: DETAILS }, ...REST] } as const

/** PermitBatch, as something to sign. */
export const permitTypedData = (permit: Permit, chainId: number) => ({
  domain: { name: "Permit2", chainId, verifyingContract: UNISWAP.permit2 },
  types: { PermitBatch: [{ name: "details", type: "PermitDetails[]" }, ...REST], PermitDetails: DETAILS },
  primaryType: "PermitBatch",
  message: permit,
}) as const

/** Tokens that Permit2 cannot move yet, because their owner never approved them. */
export async function tokensToApprove(client: ChainReader, owner: Address, spends: readonly Spend[]): Promise<Address[]> {
  const allowances = await Promise.all(spends.map(({ token }) =>
    client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, UNISWAP.permit2] }),
  ))
  return spends.filter(({ amount }, i) => allowances[i] < amount).map(({ token }) => token)
}

/**
 * What is left to sign so that `spender` can take `spends`: exact amounts, and only until
 * `deadline`. Undefined when nothing is.
 */
export async function permitToSign(client: ChainReader, owner: Address, spender: Address, spends: readonly Spend[], deadline: number): Promise<Permit | undefined> {
  const granted = await Promise.all(spends.map(({ token }) =>
    client.readContract({ address: UNISWAP.permit2, abi: permit2Abi, functionName: "allowance", args: [owner, token, spender] }),
  ))
  const details = spends.flatMap(({ token, amount }, i) => {
    const [allowed, expiration, nonce] = granted[i]
    // An older signature counts only if it lasts as long as the transaction may.
    return allowed >= amount && expiration >= deadline ? [] : [{ token, amount, expiration: deadline, nonce }]
  })
  return details.length ? { details, spender, sigDeadline: BigInt(deadline) } : undefined
}

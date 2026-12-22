import type { Address } from "viem"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"

const onSepolia = DATA_CHAIN_ID === 11155111

export const MARKET_SUITE = {
  token: (process.env.NEXT_PUBLIC_MARKET_TOKEN_ADDRESS || (onSepolia ? "0x3EbA7Ae98B6223a8a4568c4Db9c11AF72368f1f8" : undefined)) as Address | undefined,
  airdrop: (process.env.NEXT_PUBLIC_MARKET_AIRDROP_ADDRESS || (onSepolia ? "0xC0BC47668788b6E689141bA8c1fcFa5475c33744" : undefined)) as Address | undefined,
  staking: (process.env.NEXT_PUBLIC_MARKET_STAKING_ADDRESS || (onSepolia ? "0x5b3326b0b3B5F3aA239AB326bE86aC6115B2090E" : undefined)) as Address | undefined,
}

export const MarketTokenABI = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const

export const MarketAirdropABI = [
  { type: "function", name: "CLAIM_AMOUNT", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "CLAIM_PERIOD", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "nextClaimAt", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "claim", stateMutability: "nonpayable", inputs: [], outputs: [] },
] as const

export const MarketStakingABI = [
  { type: "function", name: "positions", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ name: "amount", type: "uint256" }, { name: "accrued", type: "uint256" }, { name: "updatedAt", type: "uint256" }] },
  { type: "function", name: "earned", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "stake", stateMutability: "nonpayable", inputs: [{ name: "amount", type: "uint256" }], outputs: [] },
  { type: "function", name: "unstake", stateMutability: "nonpayable", inputs: [{ name: "amount", type: "uint256" }], outputs: [] },
  { type: "function", name: "claimRewards", stateMutability: "nonpayable", inputs: [], outputs: [] },
] as const

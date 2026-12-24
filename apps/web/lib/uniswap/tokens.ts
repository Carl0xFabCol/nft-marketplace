// lib/uniswap/tokens.ts
import { erc20Abi, getAddress, isAddress, zeroAddress, type Address } from "viem"
import { getMarketContracts } from "@marketplace/contracts"
import { nativeCurrency } from "@/lib/chains"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import type { ChainReader } from "@/lib/tx"

export interface Token {
  address: Address
  symbol: string
  name: string
  decimals: number
  /** What the app groups it with. */
  kind?: "stable" | "defi"
}

/** Uniswap v4 trades the native currency directly, as address zero. */
export const NATIVE: Token = { address: zeroAddress, ...nativeCurrency(DATA_CHAIN_ID) }

const market = getMarketContracts(DATA_CHAIN_ID)
export const MARKET: Token | undefined = market && { address: market.token, symbol: "MARKET", name: "Market", decimals: 18 }

/** Test versions of well-known tokens, each from its own issuer. */
const OTHERS: Record<number, Token[] | undefined> = {
  11155111: [
    { address: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238", symbol: "USDC", name: "USD Coin", decimals: 6, kind: "stable" },
    { address: "0x779877A7B0D9E8603169DdbD7836e478b4624789", symbol: "LINK", name: "Chainlink", decimals: 18, kind: "defi" },
    { address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", symbol: "UNI", name: "Uniswap", decimals: 18, kind: "defi" },
    { address: "0x08210F9170F89Ab7658F0B5E3fF39b0E03C594D4", symbol: "EURC", name: "Euro Coin", decimals: 6, kind: "stable" },
  ],
}

/** The tokens the app offers by itself. Any other one is found by its address. */
export const TOKENS: readonly Token[] = [NATIVE, ...(MARKET ? [MARKET] : []), ...(OTHERS[DATA_CHAIN_ID] ?? [])]

export const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const isNative = (address: string) => sameAddress(address, zeroAddress)

export function listedToken(address: string): Token | undefined {
  return TOKENS.find((token) => sameAddress(token.address, address))
}

/** Two tokens in the path of a page: "ETH/USDC". The unlisted ones go by address, as anybody can take a symbol. */
export const pairPath = (...tokens: [Token, Token]) => tokens.map(({ address, symbol }) => (listedToken(address) ? symbol : address)).join("/")

/** The order in which a pool keeps its two tokens. */
export function sortTokens<T extends { address: Address }>(a: T, b: T): [T, T] {
  return BigInt(a.address) < BigInt(b.address) ? [a, b] : [b, a]
}

/** Symbols can say anything on chain: only a short, printable part is shown. */
const clean = (text: string, limit: number) => text.replace(/[^\x20-\x7e]/g, "").trim().slice(0, limit)

/** Reads tokens by address. Those that are not ERC-20 are missing from the result. */
export async function readTokens(client: ChainReader, addresses: readonly string[]): Promise<Token[]> {
  const found = await Promise.all(addresses.map(async (text): Promise<Token | null> => {
    if (!isAddress(text)) return null
    const listed = listedToken(text)
    if (listed) return listed
    const address = getAddress(text)
    try {
      const [symbol, decimals, name] = await Promise.all([
        client.readContract({ address, abi: erc20Abi, functionName: "symbol" }),
        client.readContract({ address, abi: erc20Abi, functionName: "decimals" }),
        client.readContract({ address, abi: erc20Abi, functionName: "name" }).catch(() => ""),
      ])
      return { address, symbol: clean(symbol, 12) || "?", name: clean(name, 40), decimals }
    } catch {
      return null
    }
  }))
  return found.filter((token) => token !== null)
}

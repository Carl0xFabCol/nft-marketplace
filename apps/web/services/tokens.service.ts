import { notFound } from "next/navigation"
import { isAddress } from "viem"
import { readTokens, sameAddress, TOKENS, type Token } from "@/lib/uniswap/tokens"
import { chainClient } from "@/services/chain"

/** The two tokens of a path such as /swap/ETH/0x…: by symbol those of the app, by address any other. */
export async function tokensFromPath(pair: string[] = []): Promise<Token[]> {
  if (pair.length === 0) return []
  if (pair.length !== 2) notFound()
  const tokens = await Promise.all(pair.map(async (part) => {
    const listed = TOKENS.find(({ symbol }) => symbol.toLowerCase() === part.toLowerCase())
    if (listed) return listed
    return isAddress(part, { strict: false }) ? (await readTokens(chainClient, [part.toLowerCase()]))[0] : undefined
  }))
  const [a, b] = tokens
  if (!a || !b || sameAddress(a.address, b.address)) notFound()
  return [a, b]
}

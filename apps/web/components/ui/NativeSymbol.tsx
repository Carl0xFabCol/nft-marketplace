import { nativeCurrency } from "@/lib/chains"

/**
 * The chain's native currency symbol (e.g. "ETH" on Sepolia), read from the
 * chain config in lib/chains.ts. Never hard-code a currency symbol in the UI.
 * Hook-free, so it renders in server and client components alike.
 */
export function NativeSymbol({ chainId, className }: { chainId?: number; className?: string }) {
  return <span className={className}>{nativeCurrency(chainId).symbol}</span>
}

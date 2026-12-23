"use client"

import { useQuery } from "@tanstack/react-query"
import { useReadContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { useWallet } from "@/hooks/useWallet"
import { MiColeccionABI, MarketplaceABI } from "@/lib/abi"
import { useContractAddresses } from "@/hooks/useContractAddresses"

/**
 * Supply, price and mint window of a launchpad collection, read together so that
 * a card renders once. Collections registered from outside may lack some of
 * these functions, which then stay undefined.
 */
export function useNftStats(NFT_CONTRACT_ADDRESS: `0x${string}`, chainId: number) {
  const client = useChainReader({ chainId })
  const { data, refetch } = useQuery({
    queryKey: ["nft-stats", chainId, NFT_CONTRACT_ADDRESS],
    enabled: !!client,
    // Keep the launchpad supply counter live while others mint.
    refetchInterval: 30_000,
    queryFn: async () => {
      const contract = { address: NFT_CONTRACT_ADDRESS, abi: MiColeccionABI } as const
      // Sent at once, so the client packs them, and those of the other cards, in one multicall.
      const results = await Promise.allSettled([
        client!.readContract({ ...contract, functionName: "totalSupply" }),
        client!.readContract({ ...contract, functionName: "maxSupply" }),
        client!.readContract({ ...contract, functionName: "mintPrice" }),
        client!.readContract({ ...contract, functionName: "mintEndsAt" }),
        client!.readContract({ ...contract, functionName: "isMintActive" }),
      ])
      const [totalSupply, maxSupply, mintPrice, mintEndsAt, isMintActive] = results
      // Nothing answered: the RPC failed, so let the query retry.
      if (totalSupply.status === "rejected" && results.every((result) => result.status === "rejected")) throw totalSupply.reason
      return {
        totalSupply: valueOf(totalSupply),
        maxSupply: valueOf(maxSupply),
        mintPrice: valueOf(mintPrice),
        mintEndsAt: valueOf(mintEndsAt),
        isMintActive: valueOf(isMintActive),
      }
    },
  })
  return { ...data, refetchTotalSupply: refetch }
}

const valueOf = <T,>(result: PromiseSettledResult<T>): T | undefined => (result.status === "fulfilled" ? result.value : undefined)

/** Marketplace fee in basis points. */
export function useMarketplaceFee(chainId: number) {
  const { MARKETPLACE_CONTRACT_ADDRESS } = useContractAddresses(chainId)
  const { data } = useReadContract({
    address: MARKETPLACE_CONTRACT_ADDRESS,
    abi: MarketplaceABI,
    functionName: "marketplaceFee",
    chainId,
    query: { enabled: !!MARKETPLACE_CONTRACT_ADDRESS },
  })
  return data
}

/**
 * External collection registration is restricted to the marketplace owner/admin.
 * Launchpad-created collections are registered automatically by the factory.
 */
export function useIsMarketplaceAdmin(chainId: number) {
  const { MARKETPLACE_CONTRACT_ADDRESS } = useContractAddresses(chainId)
  const { address } = useWallet()
  const { data: owner } = useReadContract({
    address: MARKETPLACE_CONTRACT_ADDRESS,
    abi: MarketplaceABI,
    functionName: "owner",
    chainId,
    query: { enabled: !!address && !!MARKETPLACE_CONTRACT_ADDRESS },
  })
  return !!address && !!owner && address.toLowerCase() === owner.toLowerCase()
}

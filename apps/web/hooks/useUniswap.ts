"use client"

import { useSyncExternalStore } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { erc20Abi, maxUint256, type Address } from "viem"
import { useSignTypedData, useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { useTransaction, type TransactionLabels } from "@/hooks/useTransaction"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { permit2Abi, positionManagerAbi, UNISWAP, universalRouterAbi } from "@/lib/uniswap/contracts"
import { permitToSign, permitTypedData, tokensToApprove, type SignedPermit } from "@/lib/uniswap/permit2"
import { readPositionIds, readPositions, type PositionCall } from "@/lib/uniswap/positions"
import type { encodeSwap } from "@/lib/uniswap/swap"
import { isNative, type Token } from "@/lib/uniswap/tokens"

/** Everything read from Uniswap is under this key. */
export const UNISWAP_KEY = "uniswap"

/** Time for a transaction to be mined before Uniswap refuses it. */
const VALID_SECONDS = 20 * 60
export const newDeadline = () => Math.floor(Date.now() / 1000) + VALID_SECONDS

/** What the wallet has of each token, by lowercase address. */
export function useBalances(tokens: readonly Token[]) {
  const { address: owner } = useWallet()
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { data } = useQuery({
    queryKey: ["token-balances", owner, tokens.map((token) => token.address).join()],
    enabled: !!owner && !!client,
    refetchInterval: 30_000,
    queryFn: async () => {
      const amounts = await Promise.all(tokens.map(({ address }) => isNative(address)
        ? client!.getBalance({ address: owner! })
        : client!.readContract({ address, abi: erc20Abi, functionName: "balanceOf", args: [owner!] }).catch(() => null)))
      return new Map(tokens.map((token, i) => [token.address.toLowerCase(), amounts[i]]))
    },
  })
  return (token: Token) => data?.get(token.address.toLowerCase()) ?? undefined
}

/** Every position of the wallet. */
export function usePositions() {
  const { address: owner } = useWallet()
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  // Finding them can take many calls, so only what they are worth is read every so often.
  const { data: ids, isError, refetch } = useQuery({
    queryKey: [UNISWAP_KEY, "position-ids", owner],
    enabled: !!owner && !!client,
    queryFn: () => readPositionIds(client!, owner!),
  })
  const positions = useQuery({
    queryKey: [UNISWAP_KEY, "positions", ids?.join()],
    enabled: !!ids && !!client,
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const positions = await readPositions(client!, ids!)
      // Emptied elsewhere: nothing left to manage.
      return positions.filter(({ liquidity, fees }) => liquidity > 0n || fees[0] > 0n || fees[1] > 0n)
    },
  })
  return { data: positions.data, isError: isError || positions.isError, refetch: () => (isError ? refetch() : positions.refetch()) }
}

interface TokenAmount {
  token: Token
  amount: bigint
}

/**
 * Asks for whatever is missing before `spender` can take the tokens: an approval the first time a
 * token is used, and a signature, which it returns. `onStep` hears what the wallet is asking for.
 */
export function useSpending() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { address: owner } = useWallet()
  const { writeContractAsync } = useWriteContract()
  const { signTypedDataAsync } = useSignTypedData()
  const transact = useTransaction()

  return async (spender: Address, amounts: readonly TokenAmount[], deadline: number, onStep: (step: string) => void): Promise<SignedPermit | undefined> => {
    const tokens = amounts.filter(({ token, amount }) => !isNative(token.address) && amount > 0n)
    if (!tokens.length) return undefined
    const spends = tokens.map(({ token, amount }) => ({ token: token.address, amount }))
    const unapproved = await tokensToApprove(client!, owner!, spends)
    for (const { token } of tokens.filter((entry) => unapproved.includes(entry.token.address))) {
      onStep(`Approve ${token.symbol} in your wallet`)
      await transact(
        // Without a limit: Permit2 holds nothing and only obeys the signature below, which has one.
        () => writeContractAsync({ address: token.address, abi: erc20Abi, functionName: "approve", args: [UNISWAP.permit2, maxUint256], chainId: DATA_CHAIN_ID }),
        { pending: `Approving ${token.symbol}…`, done: `${token.symbol} approved`, failed: `${token.symbol} was not approved` },
      )
    }
    const permit = await permitToSign(client!, owner!, spender, spends, deadline)
    if (!permit) return undefined
    if (await client!.getCode({ address: owner! })) {
      // A smart account may not sign in the way Permit2 checks: it says the same with a transaction.
      for (const { token: address, amount, expiration } of permit.details) {
        const { symbol } = tokens.find((entry) => entry.token.address === address)!.token
        onStep(`Allow this amount of ${symbol} in your wallet`)
        await transact(
          () => writeContractAsync({ address: UNISWAP.permit2, abi: permit2Abi, functionName: "approve", args: [address, spender, amount, expiration], chainId: DATA_CHAIN_ID }),
          { pending: `Allowing ${symbol}…`, done: `${symbol} allowed`, failed: `${symbol} was not allowed` },
        )
      }
      return undefined
    }
    onStep("Sign the permission in your wallet")
    return { permit, signature: await signTypedDataAsync(permitTypedData(permit, DATA_CHAIN_ID)) }
  }
}

/** Sends a swap to the Universal Router. */
export function useSendSwap() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { address: account } = useWallet()
  const { writeContractAsync } = useWriteContract()
  const transact = useTransaction()

  return ({ commands, inputs, value }: ReturnType<typeof encodeSwap>, deadline: number, labels: TransactionLabels) =>
    transact(async () => {
      const call = { address: UNISWAP.universalRouter, abi: universalRouterAbi, functionName: "execute", args: [commands, inputs, BigInt(deadline)], value } as const
      // Tried first without sending it: a swap that would fail says why and costs nothing.
      await client!.simulateContract({ ...call, account })
      return writeContractAsync({ ...call, chainId: DATA_CHAIN_ID })
    }, labels)
}

/** Sends calls to the PositionManager, all in one transaction. */
export function useSendPosition() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { address: account } = useWallet()
  const { writeContractAsync } = useWriteContract()
  const transact = useTransaction()

  return ({ data, value }: PositionCall, labels: TransactionLabels) =>
    transact(async () => {
      const call = { address: UNISWAP.positionManager, abi: positionManagerAbi, functionName: "multicall", args: [data], value } as const
      await client!.simulateContract({ ...call, account })
      return writeContractAsync({ ...call, chainId: DATA_CHAIN_ID })
    }, labels)
}

const SLIPPAGE_KEY = "hypermarket.slippage"
export const DEFAULT_SLIPPAGE = 50
const MAX_SLIPPAGE = 5000
const listeners = new Set<() => void>()
let chosen: number | undefined

function readSlippage(): number {
  if (chosen !== undefined) return chosen
  try {
    const stored = Number(localStorage.getItem(SLIPPAGE_KEY) ?? NaN)
    return Number.isInteger(stored) && stored > 0 && stored <= MAX_SLIPPAGE ? stored : DEFAULT_SLIPPAGE
  } catch {
    return DEFAULT_SLIPPAGE
  }
}

/** How much worse than shown a price may get, in basis points. Remembered in this browser. */
export function useSlippage(): [bps: number, change: (bps: number) => void] {
  const bps = useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, readSlippage, () => DEFAULT_SLIPPAGE)
  return [bps, (next) => {
    chosen = Math.min(MAX_SLIPPAGE, Math.max(1, Math.round(next)))
    try {
      localStorage.setItem(SLIPPAGE_KEY, String(chosen))
    } catch {
      // Without storage it lasts until the page is reloaded.
    }
    listeners.forEach((listener) => listener())
  }]
}

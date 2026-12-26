"use client"

import { useQuery } from "@tanstack/react-query"
import type { Address } from "viem"
import { getMarketContracts } from "@marketplace/contracts"
import { useConfig, useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { getConnection } from "wagmi/actions"
import { useContractAddresses } from "@/hooks/useContractAddresses"
import { useTransaction } from "@/hooks/useTransaction"
import { useWallet } from "@/hooks/useWallet"
import { LaunchPadABI, MarketplaceABI, MarketTokenABI, StakingABI } from "@/lib/abi"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { streamAt } from "@/lib/stakingStream"
import { formatAmount } from "@/lib/uniswap/format"

export const STAKING_ADDRESS: Address | undefined = getMarketContracts(DATA_CHAIN_ID)?.staking
const TOKEN_ADDRESS = getMarketContracts(DATA_CHAIN_ID)?.token

/** The staking contract, the fees on their way to it and what the wallet has in it. */
export function useStaking() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { address: user } = useWallet()
  const { MARKETPLACE_CONTRACT_ADDRESS: router, LAUNCHPAD_CONTRACT_ADDRESS: launchpad } = useContractAddresses(DATA_CHAIN_ID)

  return useQuery({
    queryKey: ["staking", user],
    enabled: !!client && !!STAKING_ADDRESS && !!TOKEN_ADDRESS && !!router && !!launchpad,
    refetchInterval: 30_000,
    queryFn: async () => {
      const staking = { address: STAKING_ADDRESS!, abi: StakingABI } as const
      const [totalStaked, storedPerToken, storedUndistributed, streamLeft, lastUpdate, pendingFees, minimum, lockDuration, feeReceiver, launchFees, launchpadOwner, supply] = await Promise.all([
        client!.readContract({ ...staking, functionName: "totalStaked" }),
        client!.readContract({ ...staking, functionName: "rewardPerToken" }),
        client!.readContract({ ...staking, functionName: "undistributed" }),
        client!.readContract({ ...staking, functionName: "streamLeft" }),
        client!.readContract({ ...staking, functionName: "lastUpdate" }),
        client!.readContract({ ...staking, functionName: "pendingFees" }),
        client!.readContract({ ...staking, functionName: "minStakingAmount" }),
        client!.readContract({ ...staking, functionName: "lockDuration" }),
        client!.readContract({ address: router!, abi: MarketplaceABI, functionName: "feeReceiver" }),
        client!.readContract({ address: launchpad!, abi: LaunchPadABI, functionName: "accruedFees" }),
        client!.readContract({ address: launchpad!, abi: LaunchPadABI, functionName: "owner" }),
        client!.readContract({ address: TOKEN_ADDRESS!, abi: MarketTokenABI, functionName: "totalSupply" }),
      ])
      const mine = user && await Promise.all([
        client!.readContract({ address: TOKEN_ADDRESS!, abi: MarketTokenABI, functionName: "balanceOf", args: [user] }),
        client!.readContract({ ...staking, functionName: "userBalance", args: [user] }),
        client!.readContract({ ...staking, functionName: "userLockedBalance", args: [user] }),
        client!.readContract({ ...staking, functionName: "claimable", args: [user] }),
        client!.readContract({ ...staking, functionName: "claimedRewards", args: [user] }),
      ])
      // The contract only brings these up to date when somebody uses it.
      const { rewardPerToken, undistributed } = streamAt(
        { totalStaked, rewardPerToken: storedPerToken, undistributed: storedUndistributed, streamLeft, lastUpdate },
        BigInt(Math.floor(Date.now() / 1000)),
      )
      return {
        totalStaked, rewardPerToken, pendingFees, minimum, lockDuration, supply, launchFees,
        /** Not earned by anybody yet: still in the marketplace, or being shared out. */
        feesOnTheirWay: pendingFees + undistributed,
        /** False until the marketplace pays its fees to this contract. */
        routed: feeReceiver.toLowerCase() === STAKING_ADDRESS!.toLowerCase(),
        ownsLaunchpad: !!user && launchpadOwner.toLowerCase() === user.toLowerCase(),
        user: mine && {
          balance: mine[0], staked: mine[1], waiting: mine[2][0], readyAt: Number(mine[2][1]) * 1000, claimable: mine[3], claimed: mine[4],
        },
      }
    },
  })
}

export type StakingState = NonNullable<ReturnType<typeof useStaking>["data"]>

/** Everything that can be done in the staking contract. Each one ends when it is mined. */
export function useStakingActions() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const config = useConfig()
  const { writeContractAsync } = useWriteContract()
  const { LAUNCHPAD_CONTRACT_ADDRESS: launchpad } = useContractAddresses(DATA_CHAIN_ID)
  const transact = useTransaction()

  const staking = { address: STAKING_ADDRESS!, abi: StakingABI, chainId: DATA_CHAIN_ID } as const
  const token = { address: TOKEN_ADDRESS!, abi: MarketTokenABI, chainId: DATA_CHAIN_ID } as const

  return {
    stake: async (amount: bigint, onStep: (step: string) => void) => {
      const owner = getConnection(config).address
      const allowed = owner && await client!.readContract({ ...token, functionName: "allowance", args: [owner, STAKING_ADDRESS!] })
      if (allowed === undefined || allowed < amount) {
        onStep("Approve MARKET in your wallet")
        await transact(() => writeContractAsync({ ...token, functionName: "approve", args: [STAKING_ADDRESS!, amount] }), { pending: "Approving MARKET…", done: "MARKET approved", failed: "MARKET was not approved" })
      }
      onStep("Confirm the stake in your wallet")
      await transact(() => writeContractAsync({ ...staking, functionName: "stake", args: [amount] }), { pending: "Staking MARKET…", done: `Staked ${formatAmount(amount, 18)} MARKET`, failed: "Nothing was staked" })
    },
    unstake: (amount: bigint) => transact(
      () => writeContractAsync({ ...staking, functionName: "requestWithdraw", args: [amount] }),
      { pending: "Unstaking MARKET…", done: `Unstaked ${formatAmount(amount, 18)} MARKET`, failed: "Nothing was unstaked" },
    ),
    withdraw: (amount: bigint) => transact(
      () => writeContractAsync({ ...staking, functionName: "withdraw", args: [amount] }),
      { pending: "Withdrawing MARKET…", done: `Withdrew ${formatAmount(amount, 18)} MARKET`, failed: "Nothing was withdrawn" },
    ),
    claim: () => transact(
      () => writeContractAsync({ ...staking, functionName: "claimRewards" }),
      { pending: "Claiming your rewards…", done: "Rewards claimed", failed: "The rewards were not claimed" },
    ),
    collect: () => transact(
      () => writeContractAsync({ ...staking, functionName: "collectFees" }),
      { pending: "Bringing in the fees…", done: "Fees on their way to the stakers", failed: "The fees were not brought in" },
    ),
    /** Only the owner of the launchpad can. */
    sendLaunchFees: () => transact(
      () => writeContractAsync({ address: launchpad!, abi: LaunchPadABI, chainId: DATA_CHAIN_ID, functionName: "withdrawFees", args: [STAKING_ADDRESS!] }),
      { pending: "Sending the launch fees…", done: "Launch fees sent to the stakers", failed: "The launch fees were not sent" },
    ),
  }
}

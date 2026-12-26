/** What the staking contract stored the last time somebody used it. */
export interface StoredStream {
  totalStaked: bigint
  /** ETH paid so far for each token staked, scaled by 1e18. */
  rewardPerToken: bigint
  /** ETH still to be shared out. */
  undistributed: bigint
  /** Seconds until all of it is. They only pass while somebody stakes. */
  streamLeft: bigint
  lastUpdate: bigint
}

/** The same figures at `now` (in seconds). It follows `_released` of Staking.sol, without its rounding of the last wei. */
export function streamAt({ totalStaked, rewardPerToken, undistributed, streamLeft, lastUpdate }: StoredStream, now: bigint) {
  // The clock of the device can be behind the chain.
  const elapsed = now > lastUpdate ? now - lastUpdate : 0n
  if (totalStaked === 0n) return { rewardPerToken, undistributed }
  const released = elapsed >= streamLeft ? undistributed : (undistributed * elapsed) / streamLeft
  return {
    rewardPerToken: rewardPerToken + (released * 10n ** 18n) / totalStaked,
    undistributed: undistributed - released,
  }
}

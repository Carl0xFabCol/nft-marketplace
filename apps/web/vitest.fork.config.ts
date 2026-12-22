import { mergeConfig } from "vitest/config"
import base from "./vitest.config"

// Uniswap v4 on an Anvil fork of Sepolia: needs `anvil` on PATH and SEPOLIA_RPC_URL. Skipped without it.
export default mergeConfig(base, { test: { testTimeout: 180_000, hookTimeout: 180_000 } })

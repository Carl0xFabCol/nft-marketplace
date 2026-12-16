import { defineConfig } from "vitest/config"

// Fork tests: spawn Anvil forking Elysium mainnet (needs `anvil` on PATH and
// ELYSIUM_RPC_URL). Skipped when ELYSIUM_RPC_URL is unset.
export default defineConfig({
  test: {
    include: ["src/**/*.fork.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
})

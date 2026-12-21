import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // *.integration.test.ts run only via
    // `pnpm validate:integration` (its own CI job).
    exclude: ["**/node_modules/**", "**/*.integration.test.ts", "**/*.localdb.test.ts"],
    environment: "node",
  },
})

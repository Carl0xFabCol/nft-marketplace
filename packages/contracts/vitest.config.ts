import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    // *.integration.test.ts run through `pnpm validate:integration` (its own CI job).
    exclude: ["**/node_modules/**", "**/*.integration.test.ts"],
    environment: "node",
  },
})

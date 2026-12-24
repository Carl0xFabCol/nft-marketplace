import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // AuthProvider paints nothing from it and needs the status of the connection.
    ignores: ["hooks/useWallet.ts", "components/AuthProvider.tsx"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "wagmi", importNames: ["useAccount", "useConnection"], message: "Use useWallet from @/hooks/useWallet, which matches the HTML while React hydrates." }, { name: "wagmi", importNames: ["usePublicClient"], message: "Use useChainReader from @/hooks/useChainReader, which is 60 KB lighter." }],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod"

// Validates env at boot. Imported by lib/supabase/{server,admin}.ts so any
// missing/malformed var fails fast instead of producing confusing runtime errors.
export const env = createEnv({
  server: {
    SUPABASE_SERVICE_ROLE_KEY: z.string(),
    // Optional server-side RPC for /api/indexer-status (chain head). Falls
    // back to the chain's public RPC from viem when unset.
    RPC_URL: z.string().url().optional(),
    // Optional private RPC for Elysium mainnet, used by /api/orders to check
    // signed Seaport orders against the chain. Defaults to the public RPC.
    ELYSIUM_MAINNET_RPC_URL: z.string().url().optional(),
  },
  client: {
    NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string(),
  },
  runtimeEnv: {
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RPC_URL: process.env.RPC_URL,
    ELYSIUM_MAINNET_RPC_URL: process.env.ELYSIUM_MAINNET_RPC_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
})

// lib/supabase/public.ts
//
// Anonymous client for data that is the same for everyone. Unlike
// getServerSupabase it reads no cookies, so a page that only uses this one can
// be prerendered.
import { createClient } from "@supabase/supabase-js"
import { env } from "@/lib/env"

export const publicSupabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

/**
 * For the reads of a prerendered page: null if they fail during the build, which
 * must not need the database. Later failures throw, and Next.js keeps serving
 * the last good page.
 */
export function orNullInBuild<T>(read: Promise<T>): Promise<T | null> {
  return read.catch((error) => {
    if (process.env.NEXT_PHASE === "phase-production-build") return null
    throw error
  })
}

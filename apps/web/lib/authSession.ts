// lib/authSession.ts
//
// App-level login lifetime. Supabase refreshes the access token every hour on
// its own, so without a cap a wallet signature would keep a session alive
// forever. A login is valid for SESSION_MAX_AGE_MS after the wallet signed the
// login message (Supabase's `last_sign_in_at`, set by /api/auth/login).
// Both the browser (AuthProvider) and the server guards (lib/supabase/auth.ts)
// enforce this same limit.

export const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Epoch ms at which a login made at `lastSignInAt` expires, or null if unknown. */
export function sessionExpiresAt(lastSignInAt: string | null | undefined): number | null {
  if (!lastSignInAt) return null
  const signedIn = new Date(lastSignInAt).getTime()
  if (Number.isNaN(signedIn)) return null
  return signedIn + SESSION_MAX_AGE_MS
}

/** True when the login is past its lifetime. A missing or invalid timestamp is treated as expired (fail closed). */
export function isSessionExpired(lastSignInAt: string | null | undefined, now: number = Date.now()): boolean {
  const expiresAt = sessionExpiresAt(lastSignInAt)
  return expiresAt === null || now >= expiresAt
}

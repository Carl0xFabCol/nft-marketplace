"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { Session } from "@supabase/supabase-js"
import { useConnection } from "wagmi"
import { hasSavedLogin, loadSupabase, whenSupabaseLoads } from "@/lib/supabase/browser"
import { isSessionExpired, sessionExpiresAt } from "@/lib/authSession"
import { clearVault, getEntry, removeEntry, saveSession, sessionWallet, type VaultStorage } from "@/lib/sessionVault"
import { formatDuration } from "@/lib/dates"

const NOTICE_MS = 6000

// Once per page load: coming back from the landing mounts the provider again.
let restoredShown = false

export type AuthNoticeKind = "restored" | "signed-in" | "switched" | "needs-login" | "expired" | "signed-out"

export interface AuthNotice {
  kind: AuthNoticeKind
  message: string
}

interface AuthState {
  /** The login of the connected wallet, or null when that wallet has not signed in. */
  session: Session | null
  /** Epoch ms at which the current login expires (24h after the wallet signed), or null when signed out. */
  expiresAt: number | null
}

// A store, not a context: when a context changes before the code of the page has
// arrived, React swaps the page on screen for its skeleton until it does.
const SIGNED_OUT: AuthState = { session: null, expiresAt: null }
let auth = SIGNED_OUT
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useAuth() {
  return useSyncExternalStore(subscribe, () => auth, () => SIGNED_OUT)
}

/** localStorage, or a no-op store when it is unavailable (SSR, blocked storage). */
const NO_STORAGE: VaultStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
function vaultStorage(): VaultStorage {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : NO_STORAGE
  } catch {
    return NO_STORAGE
  }
}

const short = (wallet: string) => `${wallet.slice(0, 6)}…${wallet.slice(-4)}`

function remainingText(session: Session): string {
  const expiresAt = sessionExpiresAt(session.user.last_sign_in_at)
  return expiresAt ? formatDuration(expiresAt - Date.now()) : "0m"
}

/**
 * Wallet login state, one login per wallet (lib/sessionVault.ts).
 *
 * Supabase keeps a single ACTIVE session (the cookies the server reads). Every
 * wallet that signed in also has its latest tokens in the vault, so switching
 * the wallet account swaps the active session instead of logging out:
 *   - switch to a wallet with a live login → its session is restored silently;
 *   - switch to a wallet without one → `session` is null (the UI asks it to
 *     sign in) while the other wallets' logins are kept;
 *   - DISCONNECT (connected → disconnected) → every wallet is signed out.
 * Server writes stay safe either way: their guards check that the cookie's
 * wallet matches the wallet being acted on (lib/supabase/auth.ts).
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [activeSession, setActiveSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notice, setNotice] = useState<AuthNotice | null>(null)
  const { address, status } = useConnection()

  // Why the next sign-out happens, so the SIGNED_OUT event can explain it.
  const signOutReason = useRef<AuthNoticeKind | null>(null)
  // Latest session for the auth callback, which is subscribed once.
  const sessionRef = useRef<Session | null>(null)
  // Wallet whose vault session is being restored (guards against duplicate swaps).
  const restoringRef = useRef<string | null>(null)
  // Last wallet we told to sign in, so the notice shows once per switch.
  const promptedRef = useRef<string | null>(null)

  const signOut = useCallback((reason: AuthNoticeKind) => {
    signOutReason.current = reason
    const wallet = sessionWallet(sessionRef.current)
    if (reason === "signed-out") clearVault(vaultStorage())
    else if (wallet) removeEntry(vaultStorage(), wallet)
    // "local" revokes this browser's active session only; other devices stay signed in.
    loadSupabase().then((supabase) => supabase.auth.signOut({ scope: "local" })).then(() => setActiveSession(null), console.error)
  }, [])

  useEffect(() => {
    let unsubscribe = () => {}
    const listen = whenSupabaseLoads((supabase) => {
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, next) => {
        // Keep the vault on each wallet's latest tokens: refresh tokens rotate.
        if (next) saveSession(vaultStorage(), next)

        const prevWallet = sessionWallet(sessionRef.current)
        const nextWallet = sessionWallet(next)

        if (event === "INITIAL_SESSION") {
          setIsLoading(false)
          if (next && isSessionExpired(next.user.last_sign_in_at)) {
            // Never call supabase.auth from inside this callback (it can deadlock).
            setTimeout(() => signOut("expired"), 0)
            return
          }
          if (next && !restoredShown) setNotice({ kind: "restored", message: `Session restored, ${remainingText(next)} left` })
          restoredShown = true
        } else if (event === "SIGNED_IN") {
          // Supabase also emits SIGNED_IN when a tab regains focus; only announce
          // a sign-in that changed the active wallet.
          if (next && nextWallet !== prevWallet) {
            if (restoringRef.current && restoringRef.current === nextWallet) {
              setNotice({ kind: "switched", message: `Switched to ${short(nextWallet!)}, session ${remainingText(next)} left` })
            } else {
              setNotice({ kind: "signed-in", message: `Signed in, session valid for ${remainingText(next)}` })
            }
          }
        } else if (event === "SIGNED_OUT") {
          const reason = signOutReason.current
          signOutReason.current = null
          if (reason === "expired") setNotice({ kind: "expired", message: "Your session expired. Sign the login message again to continue." })
          else if (reason === "signed-out") setNotice({ kind: "signed-out", message: "Signed out of every wallet: the wallet was disconnected." })
        }
        sessionRef.current = next
        setActiveSession(next)
      })
      unsubscribe = () => subscription.unsubscribe()
    })

    const restore = () => { if (hasSavedLogin()) loadSupabase().catch(() => setIsLoading(false)) }
    restore()
    // Nobody to restore. On the next tick, not synchronously in the effect body.
    const nobody = hasSavedLogin() ? undefined : setTimeout(() => setIsLoading(false), 0)
    // Another tab may have signed in meanwhile.
    document.addEventListener("visibilitychange", restore)

    return () => {
      clearTimeout(nobody)
      document.removeEventListener("visibilitychange", restore)
      listen()
      unsubscribe()
    }
  }, [signOut])

  const activeWallet = sessionWallet(activeSession)
  const connectedWallet = address?.toLowerCase() ?? null
  // Before the wallet reconnects on page load there is no address yet: keep
  // showing the active login rather than flashing "signed out".
  const session = activeSession && (!connectedWallet || connectedWallet === activeWallet) ? activeSession : null
  const expiresAt = session ? sessionExpiresAt(session.user.last_sign_in_at) : null

  // Tell useAuth, once the login is known.
  useEffect(() => {
    if (isLoading) return
    auth = { session, expiresAt }
    listeners.forEach((listener) => listener())
  }, [session, expiresAt, isLoading])

  // Sign the active session out exactly when its login lifetime runs out.
  const activeExpiresAt = activeSession ? sessionExpiresAt(activeSession.user.last_sign_in_at) : null
  useEffect(() => {
    if (!activeSession) return
    if (activeExpiresAt === null || activeExpiresAt <= Date.now()) {
      signOut("expired")
      return
    }
    const timer = setTimeout(() => signOut("expired"), activeExpiresAt - Date.now())
    return () => clearTimeout(timer)
  }, [activeSession, activeExpiresAt, signOut])

  // Follow the wallet. On page load wagmi starts "disconnected" and then goes
  // "reconnecting" → "connected", so a missing wallet alone is not a reason to
  // sign out: only a connected → disconnected transition is.
  const prevStatus = useRef(status)
  useEffect(() => {
    const wasConnected = prevStatus.current === "connected"
    prevStatus.current = status
    if (isLoading) return

    if (wasConnected && status === "disconnected") {
      promptedRef.current = null
      if (sessionRef.current) signOut("signed-out")
      else clearVault(vaultStorage())
      return
    }

    if (status !== "connected" || !connectedWallet || connectedWallet === activeWallet) return
    if (restoringRef.current === connectedWallet) return

    const entry = getEntry(vaultStorage(), connectedWallet)
    if (!entry) {
      // This wallet never signed in here (or its login expired): ask it to,
      // without touching the other wallets' logins.
      if (promptedRef.current === connectedWallet) return
      const timer = setTimeout(() => {
        promptedRef.current = connectedWallet
        if (activeWallet) setNotice({ kind: "needs-login", message: `${short(connectedWallet)} is not signed in yet. Your other wallet stays signed in.` })
      }, 0)
      return () => clearTimeout(timer)
    }

    restoringRef.current = connectedWallet
    loadSupabase()
      .then((supabase) => supabase.auth.setSession({ access_token: entry.accessToken, refresh_token: entry.refreshToken }))
      .then(({ error }) => {
        if (error) {
          // Revoked or rotated elsewhere: drop it and ask for a fresh signature.
          removeEntry(vaultStorage(), connectedWallet)
          promptedRef.current = connectedWallet
          setNotice({ kind: "needs-login", message: `The saved login for ${short(connectedWallet)} is no longer valid. Sign the login message again.` })
          return
        }
        promptedRef.current = null
        // Re-render server components with the swapped auth cookies.
        router.refresh()
      })
      .catch(console.error)
      .finally(() => {
        if (restoringRef.current === connectedWallet) restoringRef.current = null
      })
  }, [connectedWallet, activeWallet, status, isLoading, signOut, router])

  // Auto-dismiss notices.
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <>
      {children}
      {notice && (
        <div
          role="status"
          className={`fixed left-1/2 -translate-x-1/2 top-16 z-150 rounded-lg border px-4 py-2 text-xs shadow-lg card ${
            notice.kind === "expired" || notice.kind === "signed-out" || notice.kind === "needs-login" ? "border-[#fbc053]/60" : "border-(--accent)/40"
          }`}
        >
          <button onClick={() => setNotice(null)} className="bg-transparent! text-(--text)! p-0! text-left" aria-label="Dismiss">
            {notice.message}
          </button>
        </div>
      )}
    </>
  )
}

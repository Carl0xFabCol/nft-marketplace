"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { Session } from "@supabase/supabase-js"
import { useConnection } from "wagmi"
import { getBrowserSupabase } from "@/lib/supabase/client"
import { isSessionExpired, sessionExpiresAt } from "@/lib/authSession"
import { formatDuration } from "@/lib/dates"

const supabase = getBrowserSupabase()

const NOTICE_MS = 6000

export type AuthNoticeKind = "restored" | "signed-in" | "expired" | "signed-out"

export interface AuthNotice {
  kind: AuthNoticeKind
  message: string
}

interface AuthContextType {
  session: Session | null
  isLoading: boolean
  /** Epoch ms at which the current login expires (24h after the wallet signed), or null when signed out. */
  expiresAt: number | null
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  isLoading: true,
  expiresAt: null,
})

function remainingText(session: Session): string {
  const expiresAt = sessionExpiresAt(session.user.last_sign_in_at)
  return expiresAt ? formatDuration(expiresAt - Date.now()) : "0m"
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notice, setNotice] = useState<AuthNotice | null>(null)
  const { address, status } = useConnection()

  // Why the next sign-out happens, so the SIGNED_OUT event can explain it.
  const signOutReason = useRef<AuthNoticeKind | null>(null)
  // Latest session for the auth callback, which is subscribed once.
  const sessionRef = useRef<Session | null>(null)

  const signOut = useCallback((reason: AuthNoticeKind) => {
    signOutReason.current = reason
    // "local" clears this browser's session only; other devices stay signed in.
    supabase.auth.signOut({ scope: "local" }).then(() => setSession(null))
  }, [])

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "INITIAL_SESSION") {
        setIsLoading(false)
        if (next && isSessionExpired(next.user.last_sign_in_at)) {
          // Never call supabase.auth from inside this callback (it can deadlock).
          setTimeout(() => signOut("expired"), 0)
          return
        }
        if (next) setNotice({ kind: "restored", message: `Session restored, ${remainingText(next)} left` })
      } else if (event === "SIGNED_IN") {
        // Supabase also emits SIGNED_IN when a tab regains focus; only announce
        // a sign-in that replaced "no session".
        if (!sessionRef.current && next) setNotice({ kind: "signed-in", message: `Signed in, session valid for ${remainingText(next)}` })
      } else if (event === "SIGNED_OUT") {
        const reason = signOutReason.current
        signOutReason.current = null
        if (reason === "expired") setNotice({ kind: "expired", message: "Your session expired. Sign the login message again to continue." })
        else if (reason === "signed-out") setNotice({ kind: "signed-out", message: "Signed out: the wallet was disconnected or changed." })
      }
      sessionRef.current = next
      setSession(next)
    })

    return () => subscription.unsubscribe()
  }, [signOut])

  const expiresAt = session ? sessionExpiresAt(session.user.last_sign_in_at) : null

  // Sign out exactly when the login lifetime runs out.
  useEffect(() => {
    if (!session) return
    if (expiresAt === null || expiresAt <= Date.now()) {
      signOut("expired")
      return
    }
    const timer = setTimeout(() => signOut("expired"), expiresAt - Date.now())
    return () => clearTimeout(timer)
  }, [session, expiresAt, signOut])

  // Clear the Supabase session when the wallet no longer matches it. On page
  // load wagmi starts "disconnected" and then goes "reconnecting" →
  // "connected", so a missing wallet alone is not a reason to sign out: only
  // an account switch while connected, or a connected → disconnected
  // transition (DISCONNECT button or the wallet extension), is.
  const prevStatus = useRef(status)
  useEffect(() => {
    const wasConnected = prevStatus.current === "connected"
    prevStatus.current = status

    if (!session) return
    const sessionWallet = session.user.user_metadata?.wallet as string | undefined
    if (!sessionWallet) return

    const accountSwitched = status === "connected" && !!address && address.toLowerCase() !== sessionWallet.toLowerCase()
    const disconnected = wasConnected && status === "disconnected"

    if (accountSwitched || disconnected) signOut("signed-out")
  }, [address, status, session, signOut])

  // Auto-dismiss notices.
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <AuthContext.Provider value={{ session, isLoading, expiresAt }}>
      {children}
      {notice && (
        <div
          role="status"
          className={`fixed left-1/2 -translate-x-1/2 top-16 z-150 rounded-lg border px-4 py-2 text-xs shadow-lg card ${
            notice.kind === "expired" || notice.kind === "signed-out" ? "border-[#fbc053]/60" : "border-(--accent)/40"
          }`}
        >
          <button onClick={() => setNotice(null)} className="bg-transparent! text-(--text)! p-0! text-left" aria-label="Dismiss">
            {notice.message}
          </button>
        </div>
      )}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}

import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { queryClient, updateRow, useRows, settled } from './db'
import { forgetLinks } from './images'
import { turn } from './motion'
import { explain, forgetReturn, supabase } from './supabase'
import type { About, Profile } from './types'

export type AuthStatus = 'loading' | 'signed-out' | 'ready' | 'recovery' | 'error'
interface AuthValue {
  status: AuthStatus; email: string | null; userId: string | null
  /** Their name according to Google, when they came that way. */ fullName: string | null
  /** The welcome questions haven't been answered or skipped yet. */ welcome: boolean; endWelcome: () => void
  error: string | null; recheck: () => void; endRecovery: () => void; signOut: () => Promise<void>
}
interface Check { for: string; welcome: boolean; error: string | null }
/** Slides the wine wall across when there is one on screen; otherwise just changes. */
const change = (fn: () => void) => { if (document.querySelector('.wall')) turn('page', fn); else fn() }
const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [check, setCheck] = useState<Check | null>(null)
  const [tick, setTick] = useState(0)
  const userId = session?.user.id ?? null

  useEffect(() => {
    let who: string | null = null
    const forget = () => { queryClient.clear(); forgetLinks() }
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') { who = null; change(() => { forget(); setRecovery(false); setSession(null) }); return }
      if (next) {
        forgetReturn()
        // Someone else can sign in without the first person signing out, in another tab or by way of Google. Nothing of the first may stay on screen.
        if (who && who !== next.user.id) forget()
        who = next.user.id
      }
      setSession(next)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!userId) return
    let live = true
    const same = async () => (await supabase.auth.getSession()).data.session?.user.id === userId
    void (async () => {
      // When a sign-in can't be renewed for a moment, this would be asked as nobody and refused. That is a connection problem, not hers.
      const before = await same(), { data, error: failed } = await supabase.rpc('open_studio')
      const error = before && await same() ? failed : new Error('network')
      if (live) change(() => setCheck({ for: userId, welcome: Boolean(data?.welcome), error: error ? explain(error) : null }))
    })()
    return () => { live = false }
  }, [userId, tick])

  const recheck = useCallback(() => { setCheck(null); setTick((t) => t + 1) }, [])
  const endRecovery = useCallback(() => setRecovery(false), [])
  const endWelcome = useCallback(() => change(() => setCheck((c) => (c ? { ...c, welcome: false } : c))), [])
  const signOut = useCallback(async () => {
    // Editors save what is waiting on "pagehide". Give that a moment to finish, because saving stops once she is signed out.
    dispatchEvent(new Event('pagehide'))
    await Promise.race([settled(), new Promise((r) => setTimeout(r, 8000))])
    await supabase.auth.signOut({ scope: 'local' })
  }, [])
  const value = useMemo<AuthValue>(() => {
    const ok = check && check.for === userId ? check : null
    const status: AuthStatus = session === undefined ? 'loading' : session && recovery ? 'recovery' : !session ? 'signed-out' : !ok ? 'loading' : ok.error ? 'error' : 'ready'
    return { status, email: session?.user.email ?? null, userId, error: ok?.error ?? null, fullName: (session?.user.user_metadata?.full_name as string | undefined)?.trim() || null, welcome: Boolean(ok?.welcome), endWelcome, recheck, endRecovery, signOut }
  }, [session, userId, recovery, check, endWelcome, recheck, endRecovery, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useAuth() { const v = useContext(Ctx); if (!v) throw new Error('useAuth needs AuthProvider'); return v }

/** The profile and preferences of whoever is signed in. `profile` is null only while loading; `name` is empty until they have given one. */
export function useProfile() {
  const { userId } = useAuth()
  const { rows, loading } = useRows('profiles')
  const profile = rows.find((p) => p.id === userId) ?? null
  const save = useCallback((patch: Partial<Profile>, onClash?: () => void) => (userId ? updateRow('profiles', userId, patch, onClash) : Promise.resolve(null)), [userId])
  return { profile, loading, save, about: profile?.about ?? NOTHING, name: profile?.display_name || profile?.full_name || '', units: profile?.units ?? 'cm', currency: profile?.currency || 'PKR' } as const
}
const NOTHING: About = {}

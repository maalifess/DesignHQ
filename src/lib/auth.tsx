import type { Session } from '@supabase/supabase-js'
import { useLocation } from 'react-router-dom'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { queryClient, updateRow, useRows, settled } from './db'
import { forgetLinks } from './images'
import { turn } from './motion'
import { explain, forgetReturn, supabase } from './supabase'
import type { About, Profile } from './types'

export type AuthStatus = 'loading' | 'signed-out' | 'unclaimed' | 'offered' | 'not-owner' | 'ready' | 'recovery' | 'error'
interface AuthValue {
  status: AuthStatus; email: string | null; userId: string | null; claimed: boolean
  /** Their name according to Google, when they came that way. */ fullName: string | null
  /** The email address the owner has offered the studio to. */ offeredTo: string | null
  /** The welcome questions haven't been answered or skipped yet. */ welcome: boolean; endWelcome: () => void
  error: string | null; recheck: () => void; /** Asks again without closing the studio meanwhile. */ lookAgain: () => void; /** What the database answered to an offer just made or called off. */ noteOffer: (to: string | null) => void; endRecovery: () => void; signOut: () => Promise<void>
}
interface Check { for: string | null; claimed: boolean; owner: boolean; offered: boolean; offeredTo: string | null; welcome: boolean; error: string | null }
/** Slides the wine wall across when there is one on screen; otherwise just changes. */
const change = (fn: () => void) => { if (document.querySelector('.wall')) turn('page', fn); else fn() }
const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [check, setCheck] = useState<Check | null>(null)
  const [tick, setTick] = useState(0)
  const { pathname } = useLocation(), moved = useRef<(() => void) | null>(null)
  const latest = useRef(check); latest.current = check
  const userId = session?.user.id ?? null

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') { change(() => { queryClient.clear(); forgetLinks(); setRecovery(false); setSession(null) }); return }
      if (next) forgetReturn()
      setSession(next)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const known = session !== undefined
  useEffect(() => {
    if (!known) return
    let live = true
    const same = async () => !userId || (await supabase.auth.getSession()).data.session?.user.id === userId
    const ask = async () => {
      // When a sign-in can't be renewed for a moment, this would be asked as a stranger and truthfully answered "not the owner".
      const before = await same(), { data, error: failed } = await supabase.rpc('studio_status')
      const error = failed ?? (before && await same() ? null : new Error('network'))
      if (!live) return
      const next: Check = { for: userId, claimed: Boolean(data?.claimed), owner: Boolean(data?.is_owner), offered: Boolean(data?.offered), offeredTo: data?.offered_to ?? null, welcome: Boolean(data?.welcome), error: error ? explain(error) : null }
      const was = latest.current?.for === userId && !latest.current.error ? latest.current : null
      if (was) {
        // A quiet second look. Losing the connection for a moment is no reason to close the studio, or to empty a form.
        if (error || (next.owner === was.owner && next.offered === was.offered && next.claimed === was.claimed && next.offeredTo === was.offeredTo)) return
        if (was.owner && next.owner) { setCheck({ ...next, welcome: was.welcome }); return }
      }
      if (userId) change(() => setCheck(next)); else setCheck(next)
    }
    void ask()
    // She may have given the studio to another account, or been given it, while this tab was in the background.
    let last = Date.now()
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 60_000) { last = Date.now(); void ask() } }
    document.addEventListener('visibilitychange', back)
    moved.current = back
    return () => { live = false; document.removeEventListener('visibilitychange', back) }
  }, [known, userId, tick])
  // Going to another page is a good moment to look too, in case this tab has been in view all along.
  useEffect(() => { moved.current?.() }, [pathname])

  const recheck = useCallback(() => { setCheck(null); setTick((t) => t + 1) }, [])
  const lookAgain = useCallback(() => setTick((t) => t + 1), [])
  const noteOffer = useCallback((offeredTo: string | null) => setCheck((c) => (c ? { ...c, offeredTo } : c)), [])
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
    const status: AuthStatus = !known ? 'loading' : session && recovery ? 'recovery' : !session ? 'signed-out' : !ok ? 'loading' : ok.error ? 'error' : ok.owner ? 'ready' : ok.offered ? 'offered' : ok.claimed ? 'not-owner' : 'unclaimed'
    return { status, email: session?.user.email ?? null, userId, claimed: ok && !ok.error ? ok.claimed : true, error: ok?.error ?? null, fullName: (session?.user.user_metadata?.full_name as string | undefined)?.trim() || null, offeredTo: ok?.offeredTo ?? null, welcome: Boolean(ok?.welcome), endWelcome, recheck, lookAgain, noteOffer, endRecovery, signOut }
  }, [known, session, userId, recovery, check, endWelcome, recheck, lookAgain, noteOffer, endRecovery, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useAuth() { const v = useContext(Ctx); if (!v) throw new Error('useAuth needs AuthProvider'); return v }

/** Ariba's profile and preferences. `profile` is null only while loading. */
export function useProfile() {
  const { userId } = useAuth()
  const { rows, loading, error } = useRows('profiles')
  const profile = rows.find((p) => p.id === userId) ?? null
  const save = useCallback((patch: Partial<Profile>) => (userId ? updateRow('profiles', userId, patch) : Promise.resolve(null)), [userId])
  return { profile, loading, missing: !loading && !error && !profile, save, about: profile?.about ?? NOTHING, name: profile?.display_name || profile?.full_name || 'Ariba', units: profile?.units ?? 'cm', currency: profile?.currency || 'PKR' } as const
}
const NOTHING: About = {}

import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { queryClient, updateRow, useRows, settled } from './db'
import { forgetLinks } from './images'
import { explain, supabase } from './supabase'
import type { Profile } from './types'

export type AuthStatus = 'loading' | 'signed-out' | 'unclaimed' | 'not-owner' | 'ready' | 'recovery' | 'error'
interface AuthValue { status: AuthStatus; email: string | null; userId: string | null; claimed: boolean; error: string | null; recheck: () => void; endRecovery: () => void; signOut: () => Promise<void> }
const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [check, setCheck] = useState<{ for: string | null; claimed: boolean; owner: boolean; error: string | null } | null>(null)
  const [tick, setTick] = useState(0)
  const userId = session?.user.id ?? null

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') { queryClient.clear(); forgetLinks(); setRecovery(false) }
      setSession(next)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const known = session !== undefined
  useEffect(() => {
    if (!known) return
    let live = true
    void supabase.rpc('studio_status').then(({ data, error }) => {
      if (live) setCheck({ for: userId, claimed: Boolean(data?.claimed), owner: Boolean(data?.is_owner), error: error ? explain(error) : null })
    })
    return () => { live = false }
  }, [known, userId, tick])

  const recheck = useCallback(() => { setCheck(null); setTick((t) => t + 1) }, [])
  const endRecovery = useCallback(() => setRecovery(false), [])
  const signOut = useCallback(async () => {
    // Editors save what is waiting on "pagehide". Give that a moment to finish, because saving stops once she is signed out.
    dispatchEvent(new Event('pagehide'))
    await Promise.race([settled(), new Promise((r) => setTimeout(r, 8000))])
    await supabase.auth.signOut({ scope: 'local' })
  }, [])
  const value = useMemo<AuthValue>(() => {
    const ok = check && check.for === userId ? check : null
    const status: AuthStatus = !known ? 'loading' : session && recovery ? 'recovery' : !session ? 'signed-out' : !ok ? 'loading' : ok.error ? 'error' : ok.owner ? 'ready' : ok.claimed ? 'not-owner' : 'unclaimed'
    return { status, email: session?.user.email ?? null, userId, claimed: ok ? ok.claimed : true, error: ok?.error ?? null, recheck, endRecovery, signOut }
  }, [known, session, userId, recovery, check, recheck, endRecovery, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useAuth() { const v = useContext(Ctx); if (!v) throw new Error('useAuth needs AuthProvider'); return v }

/** Ariba's profile and preferences. `profile` is null only while loading. */
export function useProfile() {
  const { userId } = useAuth()
  const { rows, loading } = useRows('profiles')
  const profile = rows.find((p) => p.id === userId) ?? null
  const save = useCallback((patch: Partial<Profile>) => (userId ? updateRow('profiles', userId, patch) : Promise.resolve(null)), [userId])
  return { profile, loading, save, name: profile?.display_name || profile?.full_name || 'Ariba', units: profile?.units ?? 'cm', currency: profile?.currency || 'PKR' } as const
}

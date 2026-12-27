import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isConfigured = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Turns any thrown or returned error into a sentence a person can act on. */
export function explain(error: unknown): string {
  const e = error as { message?: string; code?: string } | null
  const m = e?.message ?? ''
  if (/fetch|network|load failed/i.test(m)) return "Can't reach the studio. Check your internet connection and try again."
  if (/invalid login/i.test(m)) return "That email and password don't match."
  if (/email not confirmed/i.test(m)) return 'Open the confirmation link in your email first, then sign in.'
  if (/already registered/i.test(m)) return 'That email already has an account. Sign in instead.'
  if (/jwt|token.*expired/i.test(m)) return 'You were signed out. Sign in again to keep working.'
  if (/row-level security|permission denied/i.test(m) || e?.code === '42501') return "This account isn't allowed to change that."
  if (/mime type/i.test(m)) return 'That file type is not supported. Use a PNG, JPG, WebP, GIF or PDF.'
  if (/maximum allowed size|too large/i.test(m)) return 'That file is too big. The limit is 20 MB.'
  return m || 'Something went wrong. Try again.'
}

import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isConfigured = Boolean(url && key)

/** An email link or Google can come back with a problem in the address. It is read once, then tidied away. */
function readReturn(): string | null {
  const part = [location.hash.slice(1), location.search.slice(1)].map((s) => new URLSearchParams(s)).find((p) => p.has('error') && (p.has('error_code') || p.has('error_description')))
  if (!part) return null
  history.replaceState(history.state, '', location.pathname)
  const said = part.get('error_description') ?? ''
  if (part.get('error_code') === 'otp_expired') return 'That email link has been used already, or is too old. If you opened it before, your email is confirmed, so you can just sign in.'
  if (part.get('error') === 'access_denied') return 'Google sign-in was cancelled. Try again whenever you like.'
  return `Signing in didn’t finish. ${said || 'Try again.'}`
}
export let returnedWith = readReturn()
export const forgetReturn = () => { returnedWith = null }

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Goes to Google and comes back signed in. The same button signs up and signs in. */
export async function signInWithGoogle(): Promise<{ error: unknown }> {
  const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key ?? '' } })
  // Asked first, because Supabase answers with a page of code when Google hasn't been switched on.
  if (res.ok && !(await res.json()).external?.google) return { error: new Error('Google sign-in isn’t switched on yet. Use your email and password for now.') }
  return supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin, queryParams: { prompt: 'select_account' } } })
}

/** Turns any thrown or returned error into a sentence a person can act on. */
export function explain(error: unknown): string {
  const e = error as { message?: string; code?: string } | null
  const m = e?.message ?? ''
  if (/fetch|network|load failed/i.test(m)) return "Can't reach the studio. Check your internet connection and try again."
  if (e?.code === '23505') return 'That already exists. Reload the page to see the latest.'
  if (/invalid login/i.test(m)) return "That email and password don't match."
  if (/email not confirmed/i.test(m)) return 'Open the confirmation link in your email first, then sign in.'
  // Supabase's own email service only writes to the people who run the project, and only a few times an hour.
  if (/address.*not authorized/i.test(m)) return 'We can’t send email to that address yet. Continue with Google instead, it needs no email from us.'
  if (/email rate limit|over_email_send/i.test(`${m} ${e?.code}`)) return 'Too many emails have gone out in the last hour. Continue with Google instead, or try again later.'
  if (/already registered/i.test(m)) return 'That email already has an account. Sign in instead.'
  if (/jwt|token.*expired/i.test(m)) return 'You were signed out. Sign in again to keep working.'
  if (/row-level security|permission denied/i.test(m) || (e?.code === '42501' && !/studio/i.test(m))) return "This account isn't allowed to change that."
  if (/mime type/i.test(m)) return 'That file type is not supported. Use a PNG, JPG, WebP, GIF or PDF.'
  if (/maximum allowed size|too large/i.test(m)) return 'That file is too big. The limit is 20 MB.'
  return m || 'Something went wrong. Try again.'
}

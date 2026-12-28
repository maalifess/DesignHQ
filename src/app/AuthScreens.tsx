import { ArrowLeft, MailCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '@/lib/auth'
import { explain, forgetReturn, isConfigured, returnedWith, signInWithGoogle, supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, ErrorState, Field, HangerIcon, Input } from '@/ui'
import { Rack, Wall } from './Wall'

const MIN = 10
function Frame({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[8.5rem_1fr] lg:grid-cols-[1.1fr_1fr] lg:grid-rows-1">
      <Wall><Rack /></Wall>
      <div className="flex justify-center px-5 py-9 lg:items-center lg:py-10"><div key={title} className="stagger w-full max-w-sm">
        <div className="sway-host mb-5 w-14 lg:mb-6"><HangerIcon sway={16} className="w-14 text-accent" /></div>
        <h1 className="font-display text-4xl leading-tight font-bold">{title}</h1>{intro ? <div className="mt-2 text-ink-2">{intro}</div> : <span hidden />}<div className="mt-7">{children}</div>
      </div></div>
    </main>
  )
}
const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="enter rounded-lg bg-bad-soft px-3 py-2.5 font-medium text-bad">{text}</p> : null)

function useAction(first: string | null = null) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(first)
  const run = async (job: () => PromiseLike<{ error: unknown }>, done?: () => void) => {
    setBusy(true); setProblem(null)
    try { const { error } = await job(); if (error) setProblem(explain(error)); else done?.() } catch (e) { setProblem(explain(e)) }
    setBusy(false)
  }
  return { busy, problem, setProblem, run }
}

const Google = () => <svg viewBox="0 0 48 48" className="size-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>

export function SignIn() {
  const { claimed } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'forgot' | 'sent'>('in')
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const { busy, problem, setProblem, run } = useAction(returnedWith), google = useAction()
  useEffect(forgetReturn, []) // said once
  const go = (m: typeof mode) => { setMode(m); setProblem(null); google.setProblem(null) }
  if (!isConfigured) return <Frame title="Not connected yet"><ErrorState message="VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing. Add them to .env, or to your host's settings, and rebuild." /></Frame>
  if (mode === 'sent') return <Frame title="Check your email" intro={<>We sent a link to <strong className="text-ink">{email}</strong>. Open it once, then come back here to sign in. If it isn’t there in a few minutes, look in your spam folder.</>}><MailCheck className="pop-in mb-6 size-12 text-good [animation-delay:0.25s]" aria-hidden /><Button icon={ArrowLeft} onClick={() => go('in')}>Back to sign in</Button></Frame>
  const submit = () => {
    if (mode === 'in') return run(() => supabase.auth.signInWithPassword({ email: email.trim(), password }))
    if (mode === 'forgot') return run(() => supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }), () => go('sent'))
    if (password.length < MIN) return setProblem(`Use at least ${MIN} characters for the password.`)
    return run(async () => { const r = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin } }); 
      // For an email that is already taken, Supabase answers as if all went well but sends nothing, and the only sign is an empty list.
      if (!r.error && r.data.user?.identities?.length === 0) return { error: new Error('That email already has an account. Go back and sign in, or continue with Google if that is how you made it.') }
      if (!r.error && !r.data.session) go('sent')
      return r
    })
  }
  const text = { in: ['Ariba’s Atelier', 'Sign in to open the studio.', 'Sign in'], up: claimed ? ['Create your account', 'This studio opens for one person. If it has been given to you, sign up with the email address it was given to.', 'Create account'] : ['Set up the studio', 'Create the one account that owns this studio. You’ll need the setup code next.', 'Create account'], forgot: ['Reset password', 'We’ll email you a link to choose a new one.', 'Send reset link'] }[mode]
  return (
    <Frame title={text[0]} intro={text[1]}>
      {mode !== 'forgot' && <div className="mb-6 space-y-3">
        <Button busy={google.busy} disabled={busy} className="w-full" onClick={() => void google.run(signInWithGoogle)}>{!google.busy && <Google />}{mode === 'in' ? 'Continue with Google' : 'Sign up with Google'}</Button>
        <Problem text={google.problem} />
        <p className="flex items-center gap-3 pt-2 text-sm text-ink-2 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or use your email</p>
      </div>}
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <Field label="Email"><Input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== 'forgot' && <Field label="Password" hint={mode === 'up' ? `At least ${MIN} characters.` : undefined}><Input type="password" name="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        <Problem text={problem} />
        <Button type="submit" variant="primary" busy={busy} className="w-full">{text[2]}</Button>
      </form>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 font-semibold text-accent">
        {mode === 'in' ? <><button type="button" className="min-h-10 hover:underline" onClick={() => go('forgot')}>Forgot password?</button><button type="button" className="min-h-10 hover:underline" onClick={() => go('up')}>{claimed ? 'Create an account' : 'Set up the studio'}</button></> : <button type="button" className="min-h-10 hover:underline" onClick={() => go('in')}>Back to sign in</button>}
      </div>
    </Frame>
  )
}

export function Claim() {
  const { email, recheck, signOut } = useAuth()
  const [code, setCode] = useState(''), [name, setName] = useState('Ariba')
  const { busy, problem, run } = useAction()
  return (
    <Frame title="Claim the studio" intro={<>Signed in as <strong className="text-ink">{email}</strong>. Enter the setup code to make this the only account that can open the studio.</>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => supabase.rpc('claim_studio', { setup_code: code.trim(), owner_name: name }), recheck) }}>
        <Field label="Your name"><Input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></Field>
        <Field label="Setup code" hint="It works once."><Input required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} /></Field>
        <Problem text={problem} />
        <Button type="submit" variant="primary" busy={busy} className="w-full">Open the studio</Button>
      </form>
      <button type="button" className="mt-5 min-h-10 font-semibold text-accent hover:underline" onClick={() => void signOut()}>Use a different account</button>
    </Frame>
  )
}
export function NewPassword() {
  const { endRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const { busy, problem, setProblem, run } = useAction()
  return (
    <Frame title="Choose a new password">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (password.length < MIN) return setProblem(`Use at least ${MIN} characters.`); void run(() => supabase.auth.updateUser({ password }), () => { toast.ok('Password changed'); endRecovery() }) }}>
        <Field label="New password" hint={`At least ${MIN} characters.`}><Input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Problem text={problem} /><Button type="submit" variant="primary" busy={busy} className="w-full">Save password</Button>
      </form>
    </Frame>
  )
}
export function NotOwner() {
  const { email, recheck, signOut } = useAuth()
  return (
    <Frame title="This studio is private" intro={<>It opens for one person, and <strong className="break-all text-ink">{email}</strong> isn’t the account it belongs to. If it should be yours, ask the owner to open Settings, then Account, and give the studio to this email address.</>}>
      <div className="flex flex-wrap gap-2"><Button variant="primary" onClick={recheck}>Check again</Button><Button onClick={() => void signOut()}>Sign out</Button></div>
    </Frame>
  )
}
export function Offered() {
  const { email, recheck, signOut } = useAuth()
  const { busy, problem, run } = useAction()
  return (
    <Frame title="This studio is yours to open" intro={<>It has been given to <strong className="break-all text-ink">{email}</strong>. Everything in it comes with it, and the account that had it before won’t be able to get in any more.</>}>
      <div className="space-y-4"><Problem text={problem} />
        <Button variant="primary" busy={busy} className="w-full" onClick={() => void run(() => supabase.rpc('accept_studio'), recheck)}>Open my studio</Button></div>
      <button type="button" className="mt-5 min-h-10 font-semibold text-accent hover:underline" onClick={() => void signOut()}>Use a different account</button>
    </Frame>
  )
}
export function AuthError() {
  const { error, recheck, signOut } = useAuth()
  return <Frame title="Can’t open the studio"><ErrorState message={error ?? 'Something went wrong.'} retry={recheck} /><Button variant="ghost" className="mt-3" onClick={() => void signOut()}>Sign out</Button></Frame>
}

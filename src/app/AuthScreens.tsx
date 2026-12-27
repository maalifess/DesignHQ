import { ArrowLeft } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAuth } from '@/lib/auth'
import { explain, isConfigured, supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, ErrorState, Field, HangerIcon, Input } from '@/ui'

const MIN = 10
function Frame({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div aria-hidden className="relative hidden overflow-hidden bg-[#7a0c26] lg:block">
        <div className="absolute inset-x-0 top-[17%] h-2.5 bg-gradient-to-b from-[#f6f7fa] to-[#8d92a1]" />
        <div className="absolute inset-x-[7%] top-[17%] grid grid-cols-3 gap-[4%]">
          {[['#f3d9df', '#c05070', '#5a0619'], ['#dbe7f3', '#2f5f8f', '#16324f'], ['#fcefc0', '#f5c330', '#8a6a00']].map((c, i) => (
            <div key={i} className="sway flex flex-col items-center" style={{ marginTop: -14 }}><HangerIcon className="relative z-10 w-20 text-white" /><div className="garment -mt-3 flex w-full" style={{ height: `${[56, 47, 62][i]}vh` }}>{c.map((h, j) => <span key={h} className="h-full" style={{ background: h, flex: [[5, 2, 1], [2, 4, 1], [3, 3, 2]][i][j] }} />)}</div></div>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-10"><div className="w-full max-w-sm">
        <HangerIcon className="mb-6 w-14 text-accent" /><h1 className="font-display text-4xl leading-tight font-bold">{title}</h1>{intro && <div className="mt-2 text-ink-2">{intro}</div>}<div className="mt-7">{children}</div>
      </div></div>
    </main>
  )
}
const Problem = ({ text }: { text: string | null }) => (text ? <p role="alert" className="rounded-md bg-bad-soft px-3 py-2.5 font-medium text-bad">{text}</p> : null)

function useAction() {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null)
  const run = async (job: () => PromiseLike<{ error: unknown }>, done?: () => void) => {
    setBusy(true); setProblem(null)
    try { const { error } = await job(); if (error) setProblem(explain(error)); else done?.() } catch (e) { setProblem(explain(e)) }
    setBusy(false)
  }
  return { busy, problem, setProblem, run }
}

export function SignIn() {
  const { claimed } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'forgot' | 'sent'>('in')
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const { busy, problem, setProblem, run } = useAction()
  const go = (m: typeof mode) => { setMode(m); setProblem(null) }
  if (!isConfigured) return <Frame title="Not connected yet"><ErrorState message="VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing. Add them to .env, or to your host's settings, and rebuild." /></Frame>
  if (mode === 'sent') return <Frame title="Check your email" intro={<>We sent a link to <strong className="text-ink">{email}</strong>. Open it, then come back here to sign in.</>}><Button icon={ArrowLeft} onClick={() => go('in')}>Back to sign in</Button></Frame>
  const submit = () => {
    if (mode === 'in') return run(() => supabase.auth.signInWithPassword({ email: email.trim(), password }))
    if (mode === 'forgot') return run(() => supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }), () => go('sent'))
    if (password.length < MIN) return setProblem(`Use at least ${MIN} characters for the password.`)
    return run(async () => { const r = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin } }); if (!r.error && !r.data.session) go('sent'); return r })
  }
  const text = { in: ['Ariba’s Atelier', 'Sign in to open the studio.', 'Sign in'], up: ['Set up the studio', 'Create the one account that owns this studio. You’ll need the setup code next.', 'Create account'], forgot: ['Reset password', 'We’ll email you a link to choose a new one.', 'Send reset link'] }[mode]
  return (
    <Frame title={text[0]} intro={text[1]}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <Field label="Email"><Input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== 'forgot' && <Field label="Password" hint={mode === 'up' ? `At least ${MIN} characters.` : undefined}><Input type="password" name="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        <Problem text={problem} />
        <Button type="submit" variant="primary" busy={busy} className="w-full">{text[2]}</Button>
      </form>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 font-semibold text-accent">
        {mode === 'in' ? <><button type="button" className="min-h-10 hover:underline" onClick={() => go('forgot')}>Forgot password?</button>{!claimed && <button type="button" className="min-h-10 hover:underline" onClick={() => go('up')}>Set up the studio</button>}</> : <button type="button" className="min-h-10 hover:underline" onClick={() => go('in')}>Back to sign in</button>}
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
  const { email, signOut } = useAuth()
  return <Frame title="This studio is private" intro={<>It belongs to someone else, so <strong className="text-ink">{email}</strong> can’t open it.</>}><Button onClick={() => void signOut()}>Sign out</Button></Frame>
}
export function AuthError() {
  const { error, recheck, signOut } = useAuth()
  return <Frame title="Can’t open the studio"><ErrorState message={error ?? 'Something went wrong.'} retry={recheck} /><Button variant="ghost" className="mt-3" onClick={() => void signOut()}>Sign out</Button></Frame>
}

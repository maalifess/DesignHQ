import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import { explain, supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, confirm, Field, Input, Panel, Switch } from '@/ui'

export function Account() {
  const { email, signOut } = useAuth()
  const [one, setOne] = useState(''), [two, setTwo] = useState(''), [show, setShow] = useState(false)
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [leaving, setLeaving] = useState(false)
  const short = one.length < 10 ? 'Use at least 10 characters.' : null, differs = one !== two ? 'The two passwords don’t match.' : null
  const submit = async () => {
    setTried(true); setError(null)
    if (short || differs || busy) return
    setBusy(true)
    const { error: e } = await supabase.auth.updateUser({ password: one })
    setBusy(false)
    if (e) { setError(/reauth|recent/i.test(e.message) ? 'For safety, sign out and in again, then change your password.' : explain(e)); return }
    setOne(''); setTwo(''); setTried(false); toast.ok('Password changed')
  }
  const type = show ? 'text' : 'password'
  return (
    <div className="space-y-6">
      <Panel title="Signed in as" action={<Button icon={LogOut} busy={leaving} onClick={() => { setLeaving(true); void signOut().finally(() => setLeaving(false)) }}>Sign out</Button>}><p className="text-lg font-semibold break-all">{email ?? 'Unknown'}</p><p className="mt-1 text-sm text-ink-2">Signing out only affects this device.</p></Panel>
      <Panel title="Change password"><form className="max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <input type="text" name="username" autoComplete="username" value={email ?? ''} readOnly hidden />
        <Field label="New password" hint="At least 10 characters. A few unrelated words work well." error={tried ? short : null}><Input type={type} autoComplete="new-password" value={one} onChange={(e) => setOne(e.target.value)} /></Field>
        <Field label="New password again" error={tried && !short ? differs : null}><Input type={type} autoComplete="new-password" value={two} onChange={(e) => setTwo(e.target.value)} /></Field>
        <Switch checked={show} onChange={setShow} label="Show passwords" />
        {error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-bad">{error}</p>}
        <Button type="submit" variant="primary" busy={busy}>Change password</Button>
      </form></Panel>
      <HandOver />
    </div>
  )
}

/** Moves the whole studio to another account, once that person has signed in and accepted. */
function HandOver() {
  const { offeredTo, noteOffer } = useAuth()
  const [to, setTo] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const offer = async (email: string | null) => {
    setBusy(true); setError(null)
    const { data, error: e } = await supabase.rpc('offer_studio', { to_email: email })
    setBusy(false)
    if (e) { setError(explain(e)); return }
    setTo(''); noteOffer(data)
    toast.ok(email ? 'Ready for them to open' : 'You are keeping the studio')
  }
  const ask = async () => {
    const email = to.trim().toLowerCase()
    if (!email || busy) return
    if (await confirm({ title: 'Give the studio away?', body: <>Once <strong className="break-all text-ink">{email}</strong> signs in and opens it, everything here is theirs and this account can’t get back in. Until then you can change your mind.</>, action: 'Give the studio' })) await offer(email)
  }
  return (
    <Panel title="Give the studio to another account">
      {offeredTo ? <div className="enter space-y-4">
        <p>Waiting for <strong className="break-all">{offeredTo}</strong>. They need to sign up or sign in with that email address, with Google or a password, and choose to open it. Until they do, the studio stays yours.</p>
        <Button busy={busy} onClick={() => void offer(null)}>Keep the studio</Button>
      </div> : <form className="max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); void ask() }}>
        <p className="text-ink-2">The studio opens for one account at a time. This moves all of it, with every collection, sketch and file, to someone else’s login.</p>
        <Field label="Their email address"><Input type="email" autoComplete="off" required value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button type="submit" busy={busy}>Give the studio</Button>
      </form>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-bad-soft px-3 py-2 text-bad">{error}</p>}
    </Panel>
  )
}

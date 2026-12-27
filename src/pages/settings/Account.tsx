import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import { explain, supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, Field, Input, Panel, Switch } from '@/ui'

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
    </div>
  )
}

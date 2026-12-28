import { ImagePlus, UserRound, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { removeFiles, uploadImage } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Profile } from '@/lib/types'
import { Button, ErrorState, Field, Input, Panel, Skeleton, StudioImage, Textarea } from '@/ui'

export function ProfileForm() {
  const { profile, loading, save } = useProfile()
  if (loading) return <Skeleton className="h-96" />
  if (!profile) return <ErrorState message="Your profile could not be opened. Reload the page to try again." />
  return <div className="space-y-6"><Avatar profile={profile} save={save} /><Details key={profile.id} profile={profile} save={save} /></div>
}
type Save = (p: Partial<Profile>) => Promise<unknown>
function Avatar({ profile, save }: { profile: Profile; save: Save }) {
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const change = async (file: File | null) => {
    setBusy(true)
    const old = profile.avatar_path, up = file ? await uploadImage(file, 'avatars') : null
    if (!file || up) {
      if (await save({ avatar_path: up?.path ?? null })) { void removeFiles([old]); toast.ok(up ? 'Picture updated' : 'Picture removed') } else if (up) void removeFiles([up.path])
    }
    setBusy(false)
  }
  return (
    <Panel><div className="flex flex-wrap items-center gap-5">
      {profile.avatar_path ? <StudioImage path={profile.avatar_path} alt="Your picture" className="size-24 rounded-full" /> : <span className="flex size-24 items-center justify-center rounded-full bg-blush text-accent"><UserRound className="size-10" aria-hidden /></span>}
      <div className="min-w-0 flex-1"><h2 className="font-display text-2xl font-bold break-words">{profile.full_name || profile.display_name || 'Add your name'}</h2><p className="text-ink-2">{[profile.program, profile.university].filter(Boolean).join(' at ')}</p>
        <div className="mt-3 flex flex-wrap gap-2"><input ref={input} type="file" accept="image/*" aria-label="Your picture" tabIndex={-1} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void change(f) }} /><Button size="sm" icon={ImagePlus} busy={busy} onClick={() => input.current?.click()}>{profile.avatar_path ? 'Change picture' : 'Add picture'}</Button>{profile.avatar_path && <Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={() => void change(null)}>Remove</Button>}</div></div>
    </div></Panel>
  )
}
const FIELDS = ['full_name', 'display_name', 'university', 'program', 'bio'] as const
function Details({ profile, save }: { profile: Profile; save: Save }) {
  const read = (p: Profile) => Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? ''])) as Record<(typeof FIELDS)[number], string>
  const [edits, setEdits] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({}) // only what she changed, so updates from elsewhere still show
  const [busy, setBusy] = useState(false)
  const now = { ...read(profile), ...edits }, saved = read(profile)
  const dirty = FIELDS.some((k) => now[k].trim() !== saved[k].trim())
  const bind = (k: (typeof FIELDS)[number]) => ({ value: now[k], onChange: (e: { target: { value: string } }) => setEdits((v) => ({ ...v, [k]: e.target.value })) })
  const submit = async () => {
    if (!now.full_name.trim() || !dirty) return
    setBusy(true)
    const ok = await save(Object.fromEntries(FIELDS.map((k) => [k, now[k].trim() || null])))
    setBusy(false)
    if (ok) { setEdits({}); toast.ok('Profile saved') }
  }
  return (
    <Panel><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" hint="Shown on your portfolio page." error={now.full_name.trim() ? null : 'Add your name.'}><Input {...bind('full_name')} autoComplete="name" maxLength={100} /></Field>
        <Field label="Name in the studio" optional hint="What the app calls you."><Input {...bind('display_name')} maxLength={40} /></Field>
        <Field label="University" optional><Input {...bind('university')} maxLength={120} /></Field>
        <Field label="Programme" optional><Input {...bind('program')} maxLength={120} /></Field>
      </div>
      <Field label="About you" optional hint="Private. You can reuse it as the introduction on your portfolio page."><Textarea {...bind('bio')} rows={5} maxLength={800} /></Field>
      <div className="flex items-center gap-3"><Button type="submit" variant="primary" busy={busy} disabled={!dirty || !now.full_name.trim()}>Save profile</Button>{dirty && <span className="text-sm text-ink-2">Not saved yet</span>}</div>
    </form></Panel>
  )
}

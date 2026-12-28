import { useState } from 'react'
import { slugify } from '@/lib/format'
import { toast, useToasts } from '@/lib/toast'
import type { Profile } from '@/lib/types'
import { Button, Dialog, Field, Input, Textarea } from '@/ui'
import { cleanEmail, instagramHandle } from './links'

/** Title, introduction, contact details and address of the public page. */
export function PageDetails({ profile, save, publish, onClose }: { profile: Profile; save: (p: Partial<Profile>) => Promise<unknown>; publish: boolean; onClose: () => void }) {
  const [f, setF] = useState(() => ({
    title: profile.portfolio_title ?? '', bio: profile.portfolio_bio ?? '', email: profile.portfolio_email ?? '', instagram: profile.portfolio_instagram ?? '',
    slug: profile.portfolio_slug ?? slugify(`${profile.full_name || profile.display_name || 'my'} portfolio`),
  }))
  const [busy, setBusy] = useState(false), [taken, setTaken] = useState<string | null>(null)
  const set = (p: Partial<typeof f>) => setF((v) => ({ ...v, ...p }))
  const slug = slugify(f.slug)
  const slugError = slug.length < 3 ? 'Use at least 3 letters or numbers.' : taken === slug ? 'That address is taken. Try another one.' : null
  const emailError = f.email.trim() && !cleanEmail(f.email) ? 'That email address doesn’t look right.' : null
  const instaError = f.instagram.trim() && !instagramHandle(f.instagram) ? 'Use your Instagram name, such as @yourname, or a link to your profile.' : null
  const moved = Boolean(profile.portfolio_published && profile.portfolio_slug && slug !== profile.portfolio_slug)
  const submit = async () => {
    if (slugError || emailError || instaError || busy) return
    setBusy(true)
    const insta = instagramHandle(f.instagram)
    const ok = await save({ portfolio_title: f.title.trim() || null, portfolio_bio: f.bio.trim() || null, portfolio_email: cleanEmail(f.email), portfolio_instagram: insta && `@${insta}`, portfolio_slug: slug, ...(publish && { portfolio_published: true }) })
    setBusy(false)
    if (ok) { toast.ok(publish ? 'Page published' : 'Page details saved'); onClose(); return }
    // The shared error message is technical here, so say it next to the field instead.
    const clash = useToasts.getState().items.find((t) => /duplicate key|unique constraint/i.test(t.message))
    if (clash) { useToasts.getState().remove(clash.id); setTaken(slug) }
  }
  return (
    <Dialog open onClose={onClose} title={publish ? 'Before you publish' : 'Page details'} onSubmit={() => void submit()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{publish ? 'Save and publish' : 'Save details'}</Button></>}>
      <div className="space-y-4">
        {publish && <p className="rounded-lg bg-tape-soft px-4 py-3 text-tape-ink">Once it is published, anyone with the link can see your page.</p>}
        <Field label="Web address" error={slugError} hint={<>Your page will be at <strong className="font-semibold break-all text-ink">{location.host}/p/{slug}</strong>{moved && '. Links to the old address will stop working.'}</>}><Input value={f.slug} onChange={(e) => set({ slug: e.target.value })} onBlur={() => set({ slug })} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} /></Field>
        <Field label="Page title" optional hint="Large, at the top. Your name is used if you leave this empty."><Input value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} placeholder={profile.full_name || profile.display_name || ''} /></Field>
        <Field label="Short introduction" optional><Textarea rows={4} maxLength={800} value={f.bio} onChange={(e) => set({ bio: e.target.value })} /></Field>
        {!f.bio.trim() && profile.bio?.trim() && <Button size="sm" onClick={() => set({ bio: profile.bio!.trim() })}>Use the text from my profile</Button>}
        <Field label="Public email" optional error={emailError} hint="Shown to everyone who opens the page."><Input type="text" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Instagram" optional error={instaError}><Input value={f.instagram} onChange={(e) => set({ instagram: e.target.value })} placeholder="@name" autoCapitalize="none" spellCheck={false} /></Field>
      </div>
    </Dialog>
  )
}

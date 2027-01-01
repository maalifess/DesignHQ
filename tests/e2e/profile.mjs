// The profile in a backup: into the same account, into a new one, and from a file that has none.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createClient } from '@supabase/supabase-js'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'
import { ownStudio } from './kit.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64')
export default async function (open) {
  const { app, backend, stop } = await ownStudio(5190, { empty: false })
  const client = () => createClient(backend, 'local', { auth: { persistSession: false, autoRefreshToken: false } })
  const profile = async (sb) => { const { data, error } = await sb.from('profiles').select('*').single(); assert.ifError(error); return data }
  const set = async (sb, v) => assert.ifError((await sb.from('profiles').update(v).eq('id', (await profile(sb)).id)).error)
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]))
  const hers = client(), sessions = []
  const enter = async (o) => { const s = await open({ app, ...o }); sessions.push(s); return s }
  const tools = ({ page }) => ({
    page, sw: page.getByRole('switch', { name: 'Also bring back my profile and preferences' }), b: (name) => page.getByRole('button', { name, exact: true }),
    // A fresh page each time, as the profile was changed from outside it.
    choose: async (file) => { await page.goto(`${app}/settings?section=backup`); await page.getByLabel('Backup file').setInputFiles({ name: 'hers.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }); await page.getByText('In the backup', { exact: true }).waitFor() },
  })
  try {
    assert.ifError((await hers.auth.signInWithPassword(LOCAL_USER)).error)
    const avatar = `avatars/${crypto.randomUUID()}.png`; assert.ifError((await hers.storage.from('studio').upload(avatar, new Blob([PNG], { type: 'image/png' }))).error)
    await set(hers, { bio: 'Kurtas and capes', program: 'Fashion design', units: 'in', currency: 'EUR', week_starts_on: 0, avatar_path: avatar, portfolio_slug: 'ariba-work', portfolio_title: 'Ariba at work', portfolio_bio: 'Three years of cutting', portfolio_email: 'hi@ariba.test', portfolio_published: true })
    const before = await profile(hers)

    // The same account. Nothing to offer while it is all here; off until asked for once something is missing.
    const a = tools(await enter())
    await a.page.goto(`${app}/settings?section=backup`)
    const dl = a.page.waitForEvent('download'); await a.b('Download backup').click(); const file = JSON.parse(await readFile(await (await dl).path(), 'utf8'))
    assert.ok(file.files.some((f) => f.path === avatar))
    await a.choose(file); await a.page.getByText('Everything in this backup is already here.').waitFor(); assert.equal(await a.sw.count(), 0)
    await set(hers, { bio: null, portfolio_email: null, currency: 'PKR', display_name: 'Ari' })
    await a.choose(file); assert.equal(await a.sw.isChecked(), false); await a.page.getByText('Your currency is replaced with the one in the backup: EUR.', { exact: false }).waitFor()
    await a.page.getByText('what is filled in there shows straight away, your email address included.', { exact: false }).waitFor()
    await a.b('Put back missing pictures').click(); await a.page.getByText('Nothing needed adding').waitFor(); assert.equal((await profile(hers)).bio, null, 'left alone while the switch is off')
    await a.choose(file); await a.sw.check(); await a.b('Bring back my profile').click(); await a.page.getByText('Brought back your profile and preferences.').waitFor()
    const { updated_at: _a, ...now } = await profile(hers), { updated_at: _b, ...was } = before
    assert.deepEqual(now, { ...was, display_name: 'Ari' }, 'what was empty is filled, and the name she has now stays')

    // A new account: on by itself. The address is still hers over there, and nothing is made public.
    const mine = client(), me = { email: 'zoya@example.test', password: 'long-enough-pw' }, done = '2026-12-30T10:00:00+00:00'
    assert.ifError((await mine.auth.signUp(me)).error); await mine.rpc('open_studio'); await set(mine, { onboarded_at: done })
    const z = tools(await enter({ signIn: false }))
    await z.page.goto(app); await z.page.getByLabel('Email').fill(me.email); await z.page.getByLabel('Password', { exact: true }).fill(me.password); await z.b('Sign in').click(); await z.page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    await z.choose(file); assert.equal(await z.sw.isChecked(), true)
    await z.page.getByText('Your measurement units, currency and first day of the week are replaced with the ones in the backup: inches, EUR and Sunday.', { exact: false }).waitFor()
    // Pictures can take minutes. What is typed on another device while they go up is not replaced.
    let typed; await z.page.route('**/storage/v1/object/studio/**', async (r) => { await (typed ??= set(mine, { program: 'Typed meanwhile' })); await r.continue() })
    await z.page.getByRole('button', { name: /^Add \d+ items$/ }).click(); await z.page.getByText('Your profile and preferences are back too.').waitFor({ timeout: 30_000 })
    await z.page.getByText('The portfolio address “ariba-work” is already in use', { exact: false }).waitFor()
    const copy = await profile(mine), same = ['full_name', 'display_name', 'university', 'bio', 'units', 'currency', 'week_starts_on', 'portfolio_title', 'portfolio_bio', 'portfolio_email']
    assert.deepEqual(pick(copy, same), pick(before, same))
    assert.deepEqual(pick(copy, ['portfolio_slug', 'portfolio_published', 'onboarded_at']), { portfolio_slug: null, portfolio_published: false, onboarded_at: done })
    assert.equal(copy.program, 'Typed meanwhile')
    assert.ok(copy.id !== before.id && copy.avatar_path !== avatar && /^avatars\//.test(copy.avatar_path), 'the picture is a copy')
    await z.page.goto(`${app}/settings`); await z.page.getByRole('img', { name: 'Your picture' }).waitFor()
    await z.page.waitForFunction(() => { const i = document.querySelector('main img[alt="Your picture"]'); return i?.complete && i.naturalWidth > 0 })
    assert.equal((await profile(hers)).avatar_path, avatar, 'hers is untouched')

    // No pictures in the file: everything but the avatar. No profile in the file: nothing is offered.
    await set(mine, { bio: null, avatar_path: null })
    await z.choose({ ...file, files: undefined }); await z.sw.check(); await z.b('Bring back my profile').click(); await z.page.getByText('Brought back your profile and preferences.').waitFor()
    assert.deepEqual(pick(await profile(mine), ['bio', 'avatar_path']), { bio: 'Kurtas and capes', avatar_path: null })
    await set(mine, { bio: null, full_name: null, display_name: null }); const { profiles: _p, ...tables } = file.tables
    await z.choose({ ...file, tables }); await z.page.getByText('Everything in this backup is already here.').waitFor(); assert.equal(await z.sw.count(), 0)
    assert.deepEqual(sessions.flatMap((s) => s.problems).filter((p) => !/status of 409/.test(p)), [])
  } finally { await Promise.all(sessions.map((s) => s.close())); stop() }
}

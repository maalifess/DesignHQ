import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { APP } from './kit.mjs'
// Things there can only be one of: a running timer for each person, and a public address for everybody.
export default async function (open) {
  const api = `http://127.0.0.1:${Number(APP.split(':').pop()) + 49200}`, tag = Date.now().toString(36)
  // Accounts of their own, because other tests start timers in the shared one.
  const person = async (name, profile) => {
    const sb = createClient(api, 'local', { auth: { persistSession: false, autoRefreshToken: false } }), email = `${name}-${tag}@example.test`, password = 'local-only-password'
    const { data, error } = await sb.auth.signUp({ email, password }); assert.ifError(error)
    await sb.rpc('open_studio'); assert.ifError((await sb.from('profiles').update({ display_name: name, full_name: name, onboarded_at: new Date().toISOString(), ...profile }).eq('id', data.user.id)).error)
    return { sb, email, password }
  }
  await person('Sana', { portfolio_slug: `taken-${tag}` })
  const { sb, email, password } = await person('Zoya', {}), { data: [col] } = await sb.from('projects').insert({ title: 'Hem study' }).select()
  const s = await open({ signIn: false })
  try {
    const { page } = s, raw = page.getByText(/duplicate key|unique constraint/i)
    await s.go('/'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('button', { name: 'Start a timer' }).waitFor(); await page.waitForLoadState('networkidle')

    // Started on her phone while this page still shows no timer, from the top bar and from a collection.
    const said = page.getByText('A timer is already running on another device', { exact: true }), running = page.getByRole('button', { name: /^Stop timer/ }).first()
    const phone = async () => { const { data, error } = await sb.from('time_entries').insert({ note: 'On the phone' }).select().single(); assert.ifError(error); return data }
    const first = await phone()
    await page.getByRole('button', { name: 'Start a timer' }).click(); await page.getByRole('button', { name: 'Start timer' }).last().click()
    await said.waitFor(); await running.waitFor(); assert.equal(await raw.count(), 0)
    await running.click(); await page.getByText(/^Logged/).waitFor()
    assert.ok((await sb.from('time_entries').select('ended_at').eq('id', first.id).single()).data.ended_at, 'the one from the phone is the one that stopped')
    await s.go(`/collections/${col.id}?tab=plan`); await page.getByRole('button', { name: 'Start timer' }).waitFor(); await page.waitForLoadState('networkidle')
    await phone(); await page.getByRole('button', { name: 'Start timer' }).click(); await said.waitFor(); await running.waitFor(); assert.equal(await raw.count(), 0)
    assert.equal((await sb.from('time_entries').select('id').is('ended_at', null)).data.length, 1)

    // An address someone else has is said next to the field, not in a message.
    await s.go('/portfolio'); await page.getByRole('button', { name: 'Page details' }).click()
    await page.getByLabel('Web address').fill(`taken-${tag}`); await page.getByRole('button', { name: 'Save details' }).click()
    await page.getByText('That address is taken. Try another one.').waitFor(); assert.equal(await raw.count() + await page.getByText('That already exists').count(), 0)
    await page.getByLabel('Web address').fill(`free-${tag}`); await page.getByRole('button', { name: 'Save details' }).click(); await page.getByText('Page details saved').waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 409/.test(p)), [])
  } finally { await s.close() }
}

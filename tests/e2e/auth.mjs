import assert from 'node:assert/strict'
import { LOCAL_SETUP_CODE } from '../../scripts/local/backend.mjs'
import { ownStudio } from './kit.mjs'

// Needs a studio nobody has claimed, so it runs its own empty copy of the app.
export default async function (open) {
  const { app, backend, stop } = await ownStudio(5197)
  let s
  try {
    s = await open({ signIn: false })
    const { page } = s
    const fill = async (email, password, button) => { await page.getByLabel('Email').fill(email); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: button, exact: true }).click() }
    await page.goto(`${app}/collections`)
    await page.getByRole('button', { name: 'Set up the studio' }).click()
    await fill('me@example.test', 'short', 'Create account')
    await page.getByText('Use at least 10 characters').waitFor()
    await fill('me@example.test', 'long-enough-pw', 'Create account')
    await page.getByRole('heading', { name: 'Claim the studio' }).waitFor()
    await page.getByLabel('Setup code').fill('wrong')
    await page.getByRole('button', { name: 'Open the studio' }).click()
    await page.getByText('That setup code is not right').waitFor()
    await page.getByLabel('Setup code').fill(LOCAL_SETUP_CODE)
    await page.getByRole('button', { name: 'Open the studio' }).click()
    await page.getByRole('button', { name: 'Skip the questions' }).click()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    await page.reload()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Set up the studio' }).count(), 0, 'set-up is hidden once claimed')
    await fill('me@example.test', 'not-my-password', 'Sign in')
    await page.getByText("That email and password don't match").waitFor()

    // A second account can exist but gets nothing.
    const { createClient } = await import('@supabase/supabase-js')
    await createClient(backend, 'local', { auth: { persistSession: false } }).auth.signUp({ email: 'other@example.test', password: 'long-enough-pw' })
    await fill('other@example.test', 'long-enough-pw', 'Sign in')
    await page.getByRole('heading', { name: 'This studio is private' }).waitFor()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await fill('me@example.test', 'long-enough-pw', 'Sign in')
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()

    // Coming back through an email link that has been used up says so, once.
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
    await page.goto('about:blank'); await page.goto(`${app}/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=`)
    await page.getByText('That email link has been used already').waitFor()
    assert.equal(new URL(page.url()).hash, '')
    await fill('me@example.test', 'long-enough-pw', 'Sign in')
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await page.getByRole('button', { name: 'Create an account' }).waitFor()
    assert.equal(await page.getByText('That email link has been used already').count(), 0, 'and does not come back later')

    // With email confirmation on, Supabase pretends a taken address is new. She should hear the truth, not wait for an email.
    await page.route('**/auth/v1/signup*', (r) => r.fulfill({ json: { id: 'x', email: 'me@example.test', identities: [] }, headers: { 'access-control-allow-origin': '*' } }))
    await page.getByRole('button', { name: 'Create an account' }).click()
    await fill('me@example.test', 'long-enough-pw', 'Create account')
    await page.getByText('That email already has an account').waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 4/.test(p)), [])
  } finally { await s?.close(); stop() }
}

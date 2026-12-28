import assert from 'node:assert/strict'
import { ownStudio } from './kit.mjs'

// Signing up and in with an email address, on an empty copy of the app.
export default async function (open) {
  const { app, stop } = await ownStudio(5197)
  let s
  try {
    s = await open({ signIn: false })
    const { page } = s
    const fill = async (email, password, button) => { await page.getByLabel('Email').fill(email); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: button, exact: true }).click() }
    await page.goto(`${app}/collections`)
    await page.getByRole('button', { name: 'Create an account' }).click()
    await fill('me@example.test', 'short', 'Create account')
    await page.getByText('Use at least 10 characters').waitFor()
    await fill('me@example.test', 'long-enough-pw', 'Create account')
    await page.getByRole('button', { name: 'Skip the questions' }).click()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    // Without a saved name it carries the app's own, and nobody is greeted by a name that isn't theirs.
    await page.getByRole('link', { name: 'Ariba’s Atelier, home' }).waitFor()
    assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /^[A-Z][a-z ]+$/)
    await page.reload()
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    await page.getByRole('button', { name: 'Sign out' }).first().click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor()
    await fill('me@example.test', 'not-my-password', 'Sign in')
    await page.getByText("That email and password don't match").waitFor()

    // The next person to sign up gets in just the same.
    await page.getByRole('button', { name: 'Create an account' }).click()
    await fill('other@example.test', 'long-enough-pw', 'Create account')
    await page.getByRole('button', { name: 'Skip the questions' }).click()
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

    // Supabase's own email service turns most people away. That has to send them to Google, not to a dead end.
    await page.unroute('**/auth/v1/signup*')
    await page.route('**/auth/v1/signup*', (r) => r.fulfill({ status: 400, json: { code: 'email_address_not_authorized', error_code: 'email_address_not_authorized', msg: 'Email address "new@example.test" cannot be used as it is not authorized' }, headers: { 'access-control-allow-origin': '*' } }))
    await fill('new@example.test', 'long-enough-pw', 'Create account')
    await page.getByText('Continue with Google instead').waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 4/.test(p)), [])
  } finally { await s?.close(); stop() }
}

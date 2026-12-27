import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { LOCAL_SETUP_CODE } from '../../scripts/local/backend.mjs'

// Needs a studio nobody has claimed, so it runs its own empty copy of the app.
export default async function (open) {
  const app = 'http://127.0.0.1:5197'
  const server = spawn(process.execPath, [fileURLToPath(new URL('../../scripts/local/dev.mjs', import.meta.url)), '--empty'], { env: { ...process.env, APP_PORT: '5197', BACKEND_PORT: '54397' }, stdio: ['ignore', 'pipe', 'inherit'] })
  let s, t
  try {
    await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes('Local studio') && ok()); server.on('exit', () => no(new Error('local app did not start'))) })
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
    await createClient('http://127.0.0.1:54397', 'local', { auth: { persistSession: false } }).auth.signUp({ email: 'other@example.test', password: 'long-enough-pw' })
    await fill('other@example.test', 'long-enough-pw', 'Sign in')
    await page.getByRole('heading', { name: 'This studio is private' }).waitFor()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await fill('me@example.test', 'long-enough-pw', 'Sign in')
    await page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 4/.test(p)), [])
  } finally { await s?.close(); await t?.close(); server.kill() }
}

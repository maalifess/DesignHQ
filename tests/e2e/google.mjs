// Signing up and in with Google (a pretend one), and giving the studio to someone else.
import assert from 'node:assert/strict'
import { LOCAL_SETUP_CODE } from '../../scripts/local/backend.mjs'
import { ownStudio } from './kit.mjs'

export default async function (open) {
  const { app, stop } = await ownStudio(5195)
  let s
  try {
    s = await open({ signIn: false })
    const { page } = s, b = (name) => page.getByRole('button', { name, exact: true }), nav = () => page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    const google = async (who) => { await b('Continue with Google').click(); await page.getByRole('link', { name: who }).click(); await page.waitForURL(`${app}/**`) }
    const out = async () => { await b('Sign out').first().click(); await b('Continue with Google').waitFor() }

    await page.goto(app)
    await b('Set up the studio').click()
    await b('Sign up with Google').click()
    await page.getByRole('link', { name: 'ariba@atelier.test' }).click()
    await page.getByLabel('Setup code').fill(LOCAL_SETUP_CODE)
    await b('Open the studio').click()
    await b('Let’s begin').click()
    assert.equal(await page.getByLabel(/Full name/).inputValue(), 'Ariba Khan', 'the name Google knows is already filled in')
    await b('Back').click(); await b('Skip the questions').click(); await nav()
    assert.equal(new URL(page.url()).hash, '', 'nothing from Google is left in the address')
    await page.goto(`${app}/collections?new=1`)
    await page.getByLabel('Title').fill('Comes along'); await b('Add collection').click(); await page.getByText('Collection added').waitFor()
    await out()

    await google('Cancel')
    await page.getByText('Google sign-in was cancelled').waitFor()
    await google('stranger@gmail.test')
    await page.getByRole('heading', { name: 'This studio is private' }).waitFor()
    await out()
    await google('ariba@atelier.test'); await nav()

    await page.goto(`${app}/settings?section=account`)
    await page.getByLabel('Their email address').fill('Sana@Gmail.test'); await b('Give the studio').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Give the studio' }).click()
    await page.getByText('Waiting for').waitFor()
    await b('Keep the studio').click()
    await page.getByLabel('Their email address').fill('sana@gmail.test'); await b('Give the studio').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Give the studio' }).click()
    await page.getByText('Waiting for').waitFor()
    await out()

    await google('sana@gmail.test')
    await b('Open my studio').click()
    await page.getByRole('heading', { name: /come on in/ }).waitFor()
    await b('Skip the questions').click(); await nav()
    await page.goto(`${app}/collections`); await page.getByText('Comes along').first().waitFor()
    await out()
    await google('ariba@atelier.test')
    await page.getByRole('heading', { name: 'This studio is private' }).waitFor()
    await out()

    // Before Google is switched on in Supabase, the button explains itself instead of leaving the page.
    await page.route('**/auth/v1/settings', (r) => r.fulfill({ json: { external: { google: false } }, headers: { 'access-control-allow-origin': '*' } }))
    await b('Continue with Google').click()
    await page.getByText('isn’t switched on').waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 4/.test(p)), [])
  } finally { await s?.close(); stop() }
}

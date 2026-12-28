// Signing up and in with Google (a pretend one). Everyone gets a studio of their own, and nobody sees anyone else's.
import assert from 'node:assert/strict'
import { ownStudio } from './kit.mjs'

export default async function (open) {
  const { app, stop } = await ownStudio(5195)
  let s
  try {
    s = await open({ signIn: false })
    const { page } = s, b = (name) => page.getByRole('button', { name, exact: true }), nav = () => page.getByRole('navigation', { name: 'Main' }).first().waitFor()
    const google = async (who) => { await b('Continue with Google').click(); await page.getByRole('link', { name: who }).click(); await page.waitForURL(`${app}/**`) }
    const out = async () => { await b('Sign out').first().click(); await b('Continue with Google').waitFor() }
    const collections = async () => { await page.goto(`${app}/collections`); await page.getByRole('heading', { name: 'Collections', level: 1 }).waitFor(); await page.waitForLoadState('networkidle'); return page.getByText('Only for me').count() }

    await page.goto(app)
    await b('Create an account').click()
    await b('Sign up with Google').click()
    await page.getByRole('link', { name: 'ariba@atelier.test' }).click()
    await b('Let’s begin').click()
    assert.equal(await page.getByLabel(/Full name/).inputValue(), 'Ariba Khan', 'the name Google knows is already filled in')
    await b('Back').click(); await b('Skip the questions').click(); await nav()
    assert.equal(new URL(page.url()).hash, '', 'nothing from Google is left in the address')
    await page.goto(`${app}/collections?new=1`)
    await page.getByLabel('Title').fill('Only for me'); await b('Add collection').click(); await page.getByText('Collection added').waitFor()
    assert.equal(await page.title(), 'Collections | Ariba’s Atelier')
    await out()

    await google('Cancel')
    await page.getByText('Google sign-in was cancelled').waitFor()

    // Someone nobody has invited: straight into a studio of their own, with their own name on it and nothing of hers in it.
    await google('stranger@gmail.test')
    await page.getByRole('heading', { name: /come on in/ }).waitFor()
    await b('Skip the questions').click(); await nav()
    await page.getByRole('link', { name: 'Some’s Atelier, home' }).waitFor()
    assert.equal(await collections(), 0)
    assert.equal(await page.title(), 'Collections | Ariba’s Atelier', 'the app keeps its own name in the tab')

    // She signs in over them in the same browser, without anyone signing out first.
    await page.goto('about:blank'); await page.goto(`${app}/`); await nav()
    const link = await page.evaluate(async (app) => { const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token')), base = new URL(performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/rest/v1/'))).origin; return k && `${base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(app)}&who=${encodeURIComponent('ariba@atelier.test|Ariba Khan')}` }, app)
    await page.goto(link); await page.getByRole('link', { name: 'Ariba’s Atelier, home' }).waitFor()
    assert.equal(await collections(), 1, 'hers is still there')
    // And the other way round while the page stays open, as when another tab signs in as someone else.
    const page2 = await s.context.newPage(); await page2.goto(link.replace(encodeURIComponent('ariba@atelier.test|Ariba Khan'), encodeURIComponent('stranger@gmail.test|Some Stranger')))
    await page2.getByRole('link', { name: 'Some’s Atelier, home' }).waitFor()
    await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.getByRole('link', { name: 'Some’s Atelier, home' }).waitFor()
    assert.equal(await page.getByText('Only for me').count(), 0, 'nothing of hers stays on screen')
    await page2.close(); await out()

    // Before Google is switched on in Supabase, the button explains itself instead of leaving the page.
    await page.route('**/auth/v1/settings', (r) => r.fulfill({ json: { external: { google: false } }, headers: { 'access-control-allow-origin': '*' } }))
    await b('Continue with Google').click()
    await page.getByText('isn’t switched on').waitFor()
    assert.deepEqual(s.problems.filter((p) => !/status of 4/.test(p)), [])
  } finally { await s?.close(); stop() }
}

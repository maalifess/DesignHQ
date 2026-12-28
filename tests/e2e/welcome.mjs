// The welcome questions: every answer is kept, survives a reload and a failed save, and changes something in the studio.
import assert from 'node:assert/strict'
import { LOCAL_SETUP_CODE } from '../../scripts/local/backend.mjs'
import { ownStudio } from './kit.mjs'

export default async function (open) {
  const { app, stop } = await ownStudio(5194)
  let s
  try {
    s = await open({ signIn: false })
    const { page } = s, b = (name) => page.getByRole('button', { name, exact: true }), pick = (name) => page.getByRole('button', { name }).click(), next = () => b('Next').click()
    const pressed = (name) => page.getByRole('button', { name }).getAttribute('aria-pressed')
    await page.goto(app)
    await b('Set up the studio').click()
    await page.getByLabel('Email').fill('new@example.test'); await page.getByLabel('Password', { exact: true }).fill('long-enough-pw'); await b('Create account').click()
    await page.getByLabel('Setup code').fill(LOCAL_SETUP_CODE); await b('Open the studio').click()

    await b('Let’s begin').click()
    const name = page.getByLabel('Your name')
    await page.waitForFunction(() => document.activeElement?.tagName === 'INPUT')
    await name.fill('Zoya'); await page.keyboard.press('Enter')
    await pick(/Studying fashion/); await page.getByLabel(/University/).fill('Indus Valley'); await next()
    await pick(/Knitwear/); await pick(/Eastern wear/); await next()
    for (const c of ['Emerald', 'Blush', 'Navy', 'Olive', 'Sand']) await b(c).click()
    assert.equal(await b('Merlot').isDisabled(), true, 'five threads at most')
    await b('Sand').click(); await b('Olive').click()

    await page.reload()
    await page.getByRole('heading', { name: /Which threads/ }).waitFor()
    assert.equal(await pressed(/^Navy/), 'true', 'a reload keeps the place and the answers')
    await b('Back').click(); assert.equal(await pressed(/Knitwear/), 'true'); await next(); await next()

    await pick(/Inches/); await page.getByLabel(/You pay in/).selectOption('GBP'); await next()
    for (const t of [/First thing/, /After lunch/, /Golden hour/, /Past midnight/]) await pick(t)
    const hour = new Date().getHours(); await pick(hour >= 5 && hour < 12 ? /First thing/ : hour >= 12 && hour < 17 ? /After lunch/ : hour >= 17 && hour < 21 ? /Golden hour/ : /Past midnight/)
    await page.getByLabel(/Hours you/).fill('12'); await next()
    await pick(/^Sketches/); await pick(/^Deadlines/); await next()
    await pick(/Lamplight/); await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    await pick(/Daylight/); await page.waitForTimeout(150)
    const at = await b('Next').boundingBox(); await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2) // straight away, while the new theme is still opening out
    await page.getByLabel(/Collection name/).fill('First Light')

    // A save that fails keeps her here with everything still filled in, and trying again adds one collection, not two.
    await page.route('**/rest/v1/profiles*', (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue()))
    await b('Finish').click()
    await page.getByText("Can't reach the studio").first().waitFor()
    assert.equal(await page.getByLabel(/Collection name/).inputValue(), 'First Light')
    await page.unroute('**/rest/v1/profiles*')
    await b('Finish').click()
    await page.getByRole('heading', { name: 'All stitched up, Zoya' }).waitFor()
    await b('Open the studio').click()

    await page.getByRole('heading', { name: /, Zoya$/ }).waitFor()
    assert.equal(await page.getByRole('link', { name: /First Light/ }).count(), 1)
    await page.getByRole('heading', { name: 'First stitches' }).waitFor()
    await page.getByText('1 of 3 sewn on').waitFor()
    await page.getByText('of 12 h').waitFor()
    await page.getByText(/best|good hour|Golden hour/).first().waitFor()
    await page.reload(); await page.getByRole('heading', { name: 'First stitches' }).waitFor()

    await page.goto(`${app}/collections?new=1`)
    assert.equal(await page.getByLabel('Category').inputValue(), 'Assignment')
    await page.getByRole('button', { name: 'Add Emerald, #1f6b4a' }).click()
    await page.getByRole('button', { name: 'Remove Emerald' }).waitFor()
    await page.goto(`${app}/patterns?new=1`)
    await page.getByRole('dialog').waitFor()
    assert.deepEqual((await page.getByRole('dialog').getByLabel('Category').locator('option').allTextContents()).slice(1, 4), ['Knitwear', 'Kameez', 'Shalwar'], 'favourites come first')

    // Going through it again starts from the answers and leaves the rest alone.
    await page.goto(`${app}/settings?section=preferences`)
    await page.getByRole('link', { name: 'Answer them again' }).click()
    await b('Let’s begin').click(); assert.equal(await page.getByLabel('Your name').inputValue(), 'Zoya')
    await page.getByLabel(/Full name/).fill('Zoya Rahman'); await next()
    assert.equal(await page.getByLabel(/University/).inputValue(), 'Indus Valley')
    await page.reload(); await b('Back').click()
    assert.equal(await page.getByLabel(/Full name/).inputValue(), 'Zoya Rahman', 'going through it again survives a reload too')
    // On a phone held sideways the picture stays out of the way of the questions.
    await page.setViewportSize({ width: 740, height: 360 }); await next(); await b('Back').click(); await page.getByLabel(/Full name/).waitFor()
    await page.setViewportSize({ width: 1360, height: 860 }); await next()
    await next(); await pick(/Knitwear/); await pick(/Tailoring/); await next(); await next(); await next(); await next(); await next()
    assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'), '8')
    await b('Finish').click(); await page.getByRole('heading', { name: /All stitched up/ }).waitFor()
    await page.getByText('8 of 8').waitFor(); await b('Open the studio').click()
    await page.getByRole('heading', { name: /, Zoya$/ }).waitFor()
    await page.getByRole('button', { name: 'Hide the first steps' }).click()
    await page.getByRole('heading', { name: 'First stitches' }).waitFor({ state: 'detached' })
    assert.deepEqual(s.problems.filter((p) => !/ERR_FAILED|status of 4/.test(p)), [])
  } finally { await s?.close(); stop() }
}

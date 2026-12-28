import assert from 'node:assert/strict'
// Search, quick add, timer, theme, phone menu, old addresses, and what happens when a save fails.
export default async function (open) {
  const s = await open(), m = await open({ width: 390, height: 844, mobile: true, theme: 'dark' })
  try {
    const { page } = s, title = `Quick task ${Date.now()}`
    await page.getByRole('button', { name: 'Add something new' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    await page.getByLabel('What needs doing?').fill(title)
    await page.getByRole('button', { name: 'Add task' }).last().click()
    await page.getByText('Task added').waitFor()
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search the studio' }).fill(title)
    await page.getByRole('option', { name: title }).waitFor()
    await page.getByRole('combobox', { name: 'Search the studio' }).fill('soft tailoring')
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/collections\/[0-9a-f-]{36}/)
    const id = page.url().split('/').pop().split('?')[0]
    await s.go(`/projects/${id}`); await page.waitForURL(`**/collections/${id}`)

    await page.getByRole('button', { name: 'Start a timer' }).click()
    await page.getByRole('button', { name: 'Start timer' }).last().click()
    await page.getByRole('button', { name: /Stop timer/ }).first().click()
    await page.getByText(/^Logged/).waitFor()

    await page.route('**/rest/v1/tasks*', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()))
    await page.getByRole('button', { name: 'Add something new' }).click()
    await page.getByRole('menuitem', { name: 'Task' }).click()
    await page.getByLabel('What needs doing?').fill('Kept text')
    await page.getByRole('button', { name: 'Add task' }).last().click()
    await page.getByText("Can't reach the studio").waitFor()
    assert.equal(await page.getByLabel('What needs doing?').inputValue(), 'Kept text', 'typed text survives a failed save')
    await page.keyboard.press('Escape')

    assert.equal(await page.getByRole('button', { name: /theme/i }).count(), 0, 'the theme lives in Settings only')
    await s.go('/settings?section=preferences')
    const dark = page.getByRole('radio', { name: 'Dark' }).or(page.getByRole('button', { name: 'Dark', exact: true })).first()
    await dark.click()
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
    await page.reload(); await dark.waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'the choice is remembered')

    await m.page.getByRole('button', { name: 'More' }).last().click()
    await m.page.getByRole('link', { name: 'Calculators' }).last().click()
    await m.page.waitForURL('**/tools')
    for (const p of ['/', '/collections', '/planner', '/planner?tab=calendar', '/planner?tab=time', '/sketchbook', '/boards', '/boards?view=inspiration', '/notes', '/patterns', '/fit-book', '/materials', '/tools', '/portfolio', '/settings', `/collections/${id}`]) {
      await m.go(p); await m.page.locator('main h1, main h2').first().waitFor(); await m.page.waitForTimeout(250)
      assert.deepEqual(await m.overflow(), [], `sideways scroll on ${p}`)
    }
    assert.deepEqual(m.problems, [])
    assert.deepEqual(s.problems.filter((p) => !/ERR_FAILED/.test(p)), [])
  } finally { await s.close(); await m.close() }
}

// Studio home and the collections wall: create, see it hang, edit, duplicate, archive, trash, tasks.
import assert from 'node:assert/strict'
import { outlook } from '../../src/pages/studio/summary.ts'

const quiet = { late: 0, due: 0, happening: [], next: null }

export default async function (open) {
  assert.equal(outlook(quiet), 'Nothing is due soon.')
  assert.equal(outlook({ ...quiet, due: 1 }), '1 thing is due today.')
  assert.equal(outlook({ ...quiet, due: 2, next: { title: 'Soft Tailoring', days: 2 } }), '2 things are due today, and Soft Tailoring is due in 2 days.')
  assert.equal(outlook({ ...quiet, late: 3, due: 1, next: { title: 'Cape', days: 1 } }), '3 things are late, 1 is due today, and Cape is due tomorrow.')
  assert.equal(outlook({ ...quiet, late: 1, happening: ['Draping class'] }), '1 thing is late, and Draping class is today.')

  const s = await open()
  const { page } = s
  const name = `Rail test ${Date.now()}`, copyName = `${name} copy`, task = `Task ${name}`
  const dialog = page.getByRole('dialog')
  const garment = (t) => page.locator('#main').getByRole('link', { name: t, exact: true })
  const menu = async (t, item) => { await page.getByRole('button', { name: `Options for ${t}`, exact: true }).click(); await page.getByRole('menuitem', { name: item, exact: true }).click() }
  try {
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#7a0c26'; x.fillRect(0, 0, 60, 80); x.fillStyle = '#dbe7f3'; x.fillRect(0, 0, 25, 80); return c.toDataURL('image/png').split(',')[1] })
    // Create from the empty hanger, with a bad budget first, a cover and its colours.
    await page.getByRole('button', { name: 'New collection' }).click()
    await dialog.getByRole('button', { name: 'Add collection' }).click()
    await dialog.getByText('Give it a name.').waitFor()
    await dialog.getByLabel('Title').fill(name)
    await dialog.getByLabel(/^Budget/).fill('lots')
    await dialog.getByRole('button', { name: 'Add collection' }).click()
    await dialog.getByText(/Use a number/).waitFor()
    await dialog.getByLabel(/^Budget/).fill('12,500')
    await dialog.locator('input[type=file]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    await dialog.getByRole('button', { name: /^Add all/ }).click()
    assert.ok(await dialog.getByLabel('Colour name').count() >= 2)
    await dialog.getByRole('button', { name: 'Add collection' }).click()
    await dialog.waitFor({ state: 'detached' })
    await garment(name).waitFor()

    // Closing with typing in it asks first and keeps the text.
    await s.go('/collections?new=1')
    await dialog.getByLabel('Title').fill('Half typed')
    await dialog.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('dialog', { name: 'Discard your changes?' }).getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await dialog.getByLabel('Title').inputValue(), 'Half typed')
    await dialog.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('button', { name: 'Discard' }).click()
    await dialog.waitFor({ state: 'detached' })

    // Edit survives a reload.
    await page.getByLabel('Search collections').fill(name)
    await menu(name, 'Edit')
    assert.equal(await dialog.getByLabel(/^Budget/).inputValue(), '12500')
    await dialog.getByLabel(/^Course or season/).fill('Knit 204')
    await dialog.getByRole('button', { name: 'Save collection' }).click()
    await dialog.waitFor({ state: 'detached' })
    await page.reload()
    await page.getByLabel('Search collections').fill('knit 204')
    await garment(name).waitFor()

    // Duplicate, then archive and unarchive the copy.
    await page.getByLabel('Search collections').fill(name)
    await menu(name, 'Duplicate')
    await garment(copyName).waitFor()
    await menu(copyName, 'Archive')
    await garment(copyName).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /^Archived/ }).click()
    await garment(copyName).waitFor()
    await menu(copyName, 'Unarchive')
    await page.getByRole('button', { name: /^Active/ }).click()
    await garment(copyName).waitFor()

    // Trash with Undo, then tidy up.
    await menu(copyName, 'Move to trash')
    await garment(copyName).waitFor({ state: 'detached' })
    await page.locator('[data-toast]', { hasText: `Moved "${copyName}" to the trash` }).getByRole('button', { name: 'Undo' }).click() // its own Undo, not the one from unarchiving, which is still on screen
    await garment(copyName).waitFor()
    for (const t of [copyName, name]) { await menu(t, 'Move to trash'); await garment(t).waitFor({ state: 'detached' }) }

    // A task added at home is due today, and ticking it sticks.
    await s.go('/')
    await page.getByLabel('Add a task for today').fill(task)
    await page.keyboard.press('Enter')
    const box = page.getByRole('checkbox', { name: new RegExp(task) })
    await box.check()
    assert.equal(await page.getByLabel('Add a task for today').inputValue(), '')
    await page.waitForLoadState('networkidle')
    await page.reload()
    await page.getByRole('heading', { name: 'Coming up' }).waitFor()
    await page.getByRole('checkbox').first().waitFor()
    assert.equal(await box.count(), 0)
    assert.deepEqual(await s.overflow(), [])
    assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}

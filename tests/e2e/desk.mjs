// Notes, materials and calculators: the main flows, end to end.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const saved = (page) => page.getByText(/^Saved/).first().waitFor()
export default async function desk(open) {
  const tag = `desk ${Date.now().toString(36)}`
  const { page, problems, overflow, go, close } = await open()
  try {
    // Notes: a new note opens ready to type, and switching away at once keeps the last keystrokes in the right note.
    await go('/notes')
    await page.getByRole('button', { name: 'New note', exact: true }).click()
    const title = page.getByLabel('Note title'), body = page.getByRole('textbox', { name: 'Note', exact: true })
    await title.waitFor()
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title')
    await page.keyboard.type(`${tag} one`); await page.keyboard.press('Enter')
    await page.keyboard.type('First line')
    await page.getByRole('button', { name: 'Bold' }).click(); await page.keyboard.type(' in bold')
    assert.equal(await page.getByRole('button', { name: 'Bold' }).getAttribute('aria-pressed'), 'true')
    const first = page.url()
    await page.getByRole('button', { name: 'New note from a template' }).click()
    await page.getByRole('menuitem', { name: 'Fitting notes' }).click()
    await page.waitForURL((u) => u.href !== first && u.pathname !== '/notes'); await page.getByRole('heading', { name: 'What to change' }).waitFor()
    await title.fill(`${tag} two`); await title.press('Tab')
    await page.getByRole('link', { name: `${tag} one` }).click()
    await page.waitForURL(first); await body.getByText('First line in bold').waitFor(); await saved(page)
    await page.reload(); await body.getByText('First line in bold').waitFor()
    assert.equal(await title.inputValue(), `${tag} one`); assert.equal(await body.locator('strong').innerText(), ' in bold')
    await page.getByRole('link', { name: `${tag} two` }).click(); await body.getByText('What fits').waitFor(); assert.equal(await title.inputValue(), `${tag} two`)
    // Unsafe links are refused, web addresses are completed.
    await body.click(); await page.getByRole('button', { name: 'Link', exact: true }).click()
    await page.getByLabel('Web or email address').fill('javascript:alert(1)'); await page.getByRole('button', { name: 'Save link' }).click(); await page.getByText('Enter a web address such as').waitFor()
    await page.getByLabel('Web or email address').fill('shop.example'); await page.getByRole('button', { name: 'Save link' }).click()
    assert.equal(await body.locator('a').getAttribute('href'), 'https://shop.example/')
    await saved(page)
    await page.getByLabel('Search notes').fill(tag); assert.equal(await page.getByRole('region', { name: 'All notes' }).getByRole('listitem').count(), 2)
    await page.getByRole('button', { name: 'Note actions' }).click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('link', { name: `${tag} two` }).waitFor()

    // Materials: add, one-tap status, totals, shopping, export, trash.
    await go('/materials?new=1')
    await page.getByLabel('Name', { exact: true }).fill(`${tag} =lace`); await page.getByLabel('Quantity').fill('2.5'); await page.getByLabel(/Price each/).fill('0.1'); await page.getByLabel('Supplier').fill(`${tag} shop`)
    await page.getByLabel('Link').fill('javascript:alert(1)'); await page.getByRole('button', { name: 'Add material' }).last().click(); await page.getByText('Enter a web address that starts').waitFor()
    await page.getByLabel('Link').fill('shop.example/lace'); await page.getByRole('button', { name: 'Add material' }).last().click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.getByLabel('Search materials').fill(tag)
    const status = page.getByRole('group', { name: `Status of ${tag} =lace` })
    await status.getByRole('button', { name: 'Ordered' }).click(); await page.getByRole('region', { name: 'Ordered' }).getByText(`${tag} =lace`).waitFor()
    await status.getByRole('button', { name: 'To buy' }).click()
    const link = page.locator('a[href="https://shop.example/lace"]'); assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export list' }).click()])
    assert.match(await readFile(await file.path(), 'utf8'), /=lace,Fabric,To buy,2\.5,m,0\.1,0\.25,/)
    await page.getByRole('button', { name: 'Go shopping' }).click()
    const tick = page.getByRole('checkbox', { name: new RegExp(`${tag} =lace`) })
    await tick.click(); await page.waitForFunction((n) => [...document.querySelectorAll('[role=checkbox]')].some((e) => e.textContent.includes(n) && e.getAttribute('aria-checked') === 'true'), tag)
    await page.getByRole('button', { name: 'Undo' }).last().click(); await page.waitForFunction((n) => [...document.querySelectorAll('[role=checkbox]')].some((e) => e.textContent.includes(n) && e.getAttribute('aria-checked') === 'false'), tag)
    await page.getByRole('button', { name: 'Done shopping' }).click()
    await page.reload(); await page.getByLabel('Search materials').fill(tag)
    await page.getByRole('button', { name: `Actions for ${tag} =lace` }).click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click(); await page.getByText('No materials match').waitFor()

    // Calculators answer as you type and never show NaN.
    await go('/tools'); await page.getByLabel('Waist (cm)').fill('88'); await page.locator('output', { hasText: '14 cm' }).waitFor()
    await page.getByLabel('Waist (cm)').fill(''); await page.getByText('Enter a waist measurement above zero.').waitFor()
    await page.getByRole('button', { name: 'Fabric needed' }).click(); await page.getByLabel('Width (cm)', { exact: true }).first().fill('200'); await page.getByText(/wider than the fabric/).waitFor()
    for (const name of ['Gathers and pleats', 'Garment price', 'Converter', 'Button spacing']) {
      await page.getByRole('button', { name }).click(); await page.getByRole('heading', { name, level: 2 }).waitFor()
      for (const box of await page.locator('main form input').all()) { const was = await box.inputValue(); await box.fill('0'); assert.doesNotMatch(await page.locator('main').innerText(), /NaN|Infinity/); await box.fill(was) }
    }
    assert.deepEqual(await overflow(), []); assert.deepEqual(problems, [])
  } finally { await close() }
}

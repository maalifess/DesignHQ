// Patterns and the fit book: create, edit, reload, grade, export, check a fit, compare, trash and undo.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
export default async function (open) {
  const tag = Date.now().toString(36).slice(-5), title = `Test trouser ${tag}`, name = `Test person ${tag}`
  const { page, go, close, problems, overflow } = await open()
  const btn = (n, exact = true) => page.getByRole('button', { name: n, exact })
  const saved = () => page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor()
  const menu = async (label, item) => { await btn(label).click(); await page.getByRole('menuitem', { name: item }).click() }
  try {
    // A person in the fit book, entered in inches as fractions.
    await go('/fit-book?new=1')
    await page.getByRole('dialog').getByLabel('Name').fill(name)
    await page.getByRole('dialog').getByRole('button', { name: 'Add profile' }).click()
    await page.getByLabel('Waist', { exact: true }).fill('77')
    await page.getByLabel('Hip', { exact: true }).fill('101.5')
    await btn('inches').click()
    await page.getByLabel('Inseam', { exact: true }).fill('30 1/4')
    await page.getByLabel('Thigh', { exact: true }).fill('wide')
    await page.getByLabel('Height', { exact: true }).focus()
    await page.getByText('Use a number such as 25 1/4').waitFor()
    await page.getByLabel('Thigh', { exact: true }).fill('')
    await page.getByLabel('Height', { exact: true }).focus()
    await saved()
    await page.reload()
    await page.getByLabel('Inseam', { exact: true }).waitFor()
    assert.match(await page.getByLabel('Inseam', { exact: true }).inputValue(), /^76\.8[34]$/)
    await btn('inches').click()
    assert.equal(await page.getByLabel('Inseam', { exact: true }).inputValue(), '30 1/4')
    assert.deepEqual(await overflow(), [])

    // A new pattern.
    await go('/patterns')
    await page.getByRole('heading', { name: 'Basic bodice block' }).waitFor()
    await btn('Add pattern').click()
    const dialog = page.getByRole('dialog')
    assert.match(await dialog.getByLabel('Pattern number').inputValue(), /^P-\d{3,}$/)
    await dialog.getByRole('button', { name: 'Add pattern' }).click()
    await dialog.getByText('Give the pattern a title').waitFor()
    await dialog.getByLabel('Title').fill(title)
    await dialog.getByLabel('Category').selectOption('Trousers')
    await dialog.getByRole('button', { name: 'Add pattern' }).click()
    await page.getByLabel('Main fabric').fill('Wool crepe')
    await page.getByLabel('Seam allowance (mm)').fill('12.5')
    await btn('Corrected').click()
    await page.locator('input[type=file][accept*=pdf]').setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') })
    await page.getByText('That is not a PDF').waitFor()
    await page.locator('input[type=file][accept*=pdf]').setInputFiles({ name: 'trouser.pdf', mimeType: 'application/pdf', buffer: PDF })
    await page.getByRole('link', { name: /trouser\.pdf/ }).waitFor()

    // Pieces and the checklist.
    await btn('Pieces').click()
    await btn('Add piece').click()
    await page.getByLabel('Name of piece 1').fill('Front leg')
    await page.getByLabel('How many to cut of Front leg').fill('2')
    await btn('Add piece').click()
    await page.getByLabel('Name of piece 2').fill('Waistband')
    await page.getByLabel('Cut Waistband on the fold').check()
    await btn('Move Waistband up').click()
    assert.equal(await page.getByLabel('Name of piece 1').inputValue(), 'Waistband')
    await page.getByText('3 pieces to cut').waitFor()
    await saved()
    await btn('Cutting checklist').click()
    await page.getByRole('checkbox', { name: /Front leg/ }).check()
    await page.getByText('1 of 2 cut').waitFor()

    // Size chart: change units there and back, move the base, export.
    await btn('Size chart').click()
    await btn('Trouser').click()
    await page.getByLabel('Waist at base size 12').fill('80')
    await btn('inches').click()
    await btn('cm').click()
    assert.equal(await page.getByLabel('Waist at base size 12').inputValue(), '80')
    await page.getByRole('combobox', { name: 'Base size' }).selectOption('14')
    assert.equal(await page.getByLabel('Waist at base size 14').inputValue(), '85')
    await saved()
    const [csv] = await Promise.all([page.waitForEvent('download'), btn('Export CSV').click()])
    assert.match(await readFile(await csv.path(), 'utf8'), /Waist,5,70,75,80,85,90/)
    const [pdf] = await Promise.all([page.waitForEvent('download'), btn('Pattern sheet PDF').click()])
    assert.equal((await readFile(await pdf.path())).subarray(0, 5).toString(), '%PDF-')

    // Everything is still there after a reload, ticks included.
    await page.reload()
    assert.equal(await page.getByLabel('Waist at base size 14').inputValue(), '85')
    await btn('Pieces').click(); await btn('Cutting checklist').click()
    assert.ok(await page.getByRole('checkbox', { name: /Front leg/ }).isChecked())
    await btn('Details').click()
    assert.equal(await page.getByLabel('Main fabric').inputValue(), 'Wool crepe')
    assert.equal(await page.getByLabel('Seam allowance (mm)').inputValue(), '12.5')

    // Waist 77 and hip 101.5: size 12 (80 / 100) is nearest.
    await btn('Check the fit').click()
    await page.getByLabel('Check against').selectOption({ label: name })
    await page.getByText(`Size 12 is closest for ${name}`).waitFor()
    // On the waist alone, size 10 (75) is nearer.
    await page.getByLabel('Compare Hip with').selectOption('')
    await page.getByText(`Size 10 is closest for ${name}`).waitFor()

    // Duplicate, then trash both and undo one.
    await menu('More for this pattern', 'Duplicate')
    await page.waitForFunction((t) => document.querySelector('[aria-label="Pattern title"]')?.value === t, `${title} copy`)
    await page.getByRole('link', { name: /trouser\.pdf/ }).waitFor()
    await menu('More for this pattern', 'Move to trash')
    await page.waitForURL('**/patterns')
    await page.getByLabel('Search patterns').pressSequentially(tag)
    await page.getByText(/^1 of \d+ patterns$/).waitFor()
    await page.waitForURL(`**/patterns?q=${tag}`)
    await menu(`More for ${title}`, 'Move to trash')
    await page.getByText('Nothing filed under that').waitFor()
    await btn('Undo').last().click()
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
    await menu(`More for ${title}`, 'Move to trash')

    // Compare, then tidy up.
    await go('/fit-book')
    await btn('Compare two').click()
    await page.getByLabel('First').selectOption({ label: 'Studio dress form' })
    await page.getByLabel('Second').selectOption({ label: name })
    await page.getByRole('row', { name: /^Waist 69 cm 77 cm \+8 cm/ }).waitFor()
    await page.getByRole('link', { name: 'Fit book', exact: true }).last().click()
    await menu(`More for ${name}`, 'Move to trash')
    await page.getByText(`Moved "${name}" to the trash`).waitFor()
    assert.deepEqual(problems, [])
  } finally { await close() }
}

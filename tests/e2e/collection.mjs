// A collection's own page: stage, line-up, work, plan, materials and both PDFs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'

const PNG = (w, h) => { // a plain two-tone picture, wider or taller as asked
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
  const crc = (b) => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o }
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set((x - w / 2) ** 2 + (y - h / 2) ** 2 < (Math.min(w, h) / 2.5) ** 2 ? [122, 12, 38] : [219, 231, 243], y * (w * 3 + 1) + 1 + x * 3)
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

export default async function run(open, saveTo) {
  const s = await open(), { page } = s, tag = `Trial ${Date.now().toString(36)}`
  const button = (name, exact = true) => page.getByRole('button', { name, exact })
  // Scrolling closes an open menu, so let the page come to rest first.
  const menu = async (label, item) => { await button(label).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(100); await button(label).first().click(); await page.getByRole('menuitem', { name: item }).click() }
  const db = (fn, arg) => page.evaluate(`import('/src/lib/supabase.ts').then(({ supabase: sb }) => (${fn})(sb, ${JSON.stringify(arg)}))`)
  const names = () => page.getByRole('button', { name: /^Open look \d+: / }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').replace(/^Open look \d+: /, '')))
  const settle = () => page.waitForTimeout(220)
  try {
    const id = await db(`async (sb, t) => { const { data, error } = await sb.from('projects').insert({ title: t, category: 'Personal', palette: [{ name: 'Wet clay', hex: '#8c3f2f' }, { name: 'Mist', hex: '#cfd8dc' }], description: 'Checked by a script', budget: 1000 }).select().single(); if (error) throw error; await sb.from('sketches').insert({ title: t + ' loose sketch' }); return data.id }`, tag)

    // Stage, set from the tape measure
    await s.go(`/collections/${id}`)
    await page.getByTitle('Set stage to Fabric').click(); await settle(); await page.reload()
    await page.locator('[aria-current=step]', { hasText: 'Fabric' }).waitFor()

    // Looks: add with a picture and measurements, edit, reorder, duplicate, trash and undo
    const addLook = async (name, picture) => {
      await button('Add look').first().click()
      const d = page.getByRole('dialog')
      await d.getByLabel('Name', { exact: true }).fill(name)
      if (picture) { await d.locator('input[type=file]').setInputFiles({ name: 'look.png', mimeType: 'image/png', buffer: picture }); await d.getByRole('button', { name: 'Replace' }).waitFor() }
      await d.getByRole('button', { name: 'Add measurement' }).click()
      await d.getByLabel('Measurement 1 name').fill('Hem'); await d.getByLabel('Measurement 1 value').fill('64 cm')
      await d.getByRole('button', { name: 'Add look', exact: true }).click(); await d.waitFor({ state: 'detached' })
    }
    await addLook('Look A', PNG(600, 240)); await addLook('Look B'); await addLook('Look C', PNG(240, 600))
    assert.deepEqual(await names(), ['Look A', 'Look B', 'Look C'])
    await menu('Options for Look C', 'Move earlier'); await settle(); await menu('Options for Look C', 'Move earlier'); await settle()
    await page.reload(); await button('Open look 1: Look C').waitFor()
    assert.deepEqual(await names(), ['Look C', 'Look A', 'Look B'])
    const a = await button('Open look 1: Look C').boundingBox(), b = await button('Open look 3: Look B').boundingBox()
    await page.mouse.move(a.x + 60, a.y + 90); await page.mouse.down(); await page.mouse.move(a.x + 90, a.y + 100, { steps: 4 }); await page.mouse.move(b.x + 80, b.y + 100, { steps: 10 }); await settle(); await page.mouse.up(); await settle()
    assert.deepEqual(await names(), ['Look A', 'Look B', 'Look C'], 'dragging changes the order')
    await button('Open look 1: Look A').click()
    let d = page.getByRole('dialog')
    assert.equal(await d.getByLabel('Measurement 1 value').inputValue(), '64 cm')
    await d.getByLabel('Construction notes').fill('Changed my mind'); await d.getByRole('button', { name: 'Cancel' }).click()
    await button('Cancel').last().click(); assert.equal(await d.first().getByLabel('Construction notes').inputValue(), 'Changed my mind', 'typed text survives a stray close')
    await d.first().getByLabel('Status').selectOption('finished'); await d.first().getByRole('button', { name: 'Save look' }).click(); await d.first().waitFor({ state: 'detached' })
    await menu('Options for Look A', 'Duplicate'); await button('Open look 2: Look A copy').waitFor()
    await menu('Options for Look A copy', 'Move to trash'); await settle(); assert.equal((await names()).length, 3)
    await button('Undo').last().click(); await button('Open look 2: Look A copy').waitFor()

    // Work: bring in a loose sketch, take it out again
    await button('Work').click(); await button('Add existing sketches').click()
    await page.getByRole('dialog').getByText(`${tag} loose sketch`).click(); await button('Add 1 sketch').click()
    await page.getByRole('link', { name: `${tag} loose sketch` }).last().waitFor()
    await menu(`Options for ${tag} loose sketch`, 'Remove from collection'); await page.getByText('No sketches here yet.').waitFor()

    // Plan: a task and a date
    await button('Plan').click()
    await page.getByLabel('New task', { exact: true }).fill('Press the seams'); await button('Add task').click()
    // Its status changes, but not its place in this list.
    await menu('Options for Press the seams', 'Edit task'); await page.getByRole('dialog').getByLabel('Status').selectOption('doing')
    const [edit] = await Promise.all([page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/tasks')), button('Save task').click()])
    assert.equal(edit.postDataJSON().status, 'doing'); assert.ok(!('position' in edit.postDataJSON())); await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.getByLabel('Press the seams', { exact: true }).click(); await page.getByText('Done (1)').waitFor()
    await button('Add date').click(); d = page.getByRole('dialog'); await d.getByLabel('What is it?').fill('Fitting'); await d.getByLabel('Day').fill('2030-01-05'); await d.getByRole('button', { name: 'Add date' }).click(); await d.waitFor({ state: 'detached' })
    await page.getByText('Deadline, Sat, 5 Jan 2030').or(page.getByText('Deadline, Sat 5 Jan 2030')).waitFor()

    // Materials: over budget, then a new budget that covers it
    await button('Materials').click()
    await page.getByLabel('Material', { exact: true }).fill('Look cloth'); await page.getByLabel('Amount').fill('3'); await page.getByLabel(/^Price each/).fill('500'); await button('Add material').click()
    await page.getByText(/500 over budget/).waitFor()
    await page.getByLabel(/^Budget/).fill('2000'); await page.getByLabel(/^Budget/).press('Enter'); await page.getByText(/500 left in the budget/).waitFor()
    await page.getByLabel('Status of Look cloth').selectOption('in_hand'); await settle(); await page.reload()
    assert.equal(await page.getByLabel('Status of Look cloth').inputValue(), 'in_hand')

    // PDFs
    for (const [item, kind] of [['Tech pack PDF', 'tech-pack'], ['Lookbook PDF', 'lookbook']]) {
      await button('Export').click()
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()])
      assert.match(file.suggestedFilename(), new RegExp(`${kind}\\.pdf$`))
      const bytes = await readFile(await file.path()); assert.equal(bytes.subarray(0, 5).toString(), '%PDF-'); assert.ok(bytes.length > 5000)
      if (saveTo) await file.saveAs(`${saveTo}/${kind}.pdf`)
      await button('Export').waitFor()
    }
    assert.deepEqual(await s.overflow(), [])
    assert.deepEqual(s.problems, [])
  } finally {
    // Tidy up even after a failure: this script's own rows go to the trash.
    await db(`async (sb, t) => { const gone = { deleted_at: new Date().toISOString() }; await sb.from('projects').update(gone).eq('title', t); await sb.from('sketches').update(gone).eq('title', t + ' loose sketch') }`, tag).catch(() => {})
    await s.close()
  }
}

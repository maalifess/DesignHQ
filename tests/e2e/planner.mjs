// Planner: tasks board and list, calendar, time log.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const pad = (n) => String(n).padStart(2, '0')
const dayStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const field = (d) => `${dayStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const tag = () => Math.random().toString(36).slice(2, 7)
const read = async (page, click) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return readFile(await d.path(), 'utf8') }

async function tasks({ page, go, problems }, id) {
  const col = (n) => page.getByRole('region', { name: n, exact: true })
  const card = (c, t) => col(c).locator('[data-task]').filter({ hasText: t })
  const drag = async (from, to) => {
    const a = await from.boundingBox(), b = await to.boundingBox()
    await page.mouse.move(a.x + a.width / 2, a.y + 8); await page.mouse.down()
    await page.mouse.move(a.x + a.width / 2 + 12, a.y + 14, { steps: 3 }); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); await page.waitForTimeout(120); await page.mouse.up()
  }
  const A = `Baste hem ${id}`, B = `Steam wool ${id}`
  await go('/planner')
  for (const t of [B, A]) { await page.getByLabel('Add a task to To do').fill(t); await page.keyboard.press('Enter'); await card('To do', t).waitFor() }
  const order = async (c) => (await col(c).locator('[data-task]').allInnerTexts()).map((t) => t.split('\n')[0]).filter((t) => t.includes(id))
  assert.deepEqual(await order('To do'), [A, B], 'newest is on top')

  // within a column by mouse, across by mouse, then across by keyboard
  await drag(card('To do', A), card('To do', B)); await page.waitForTimeout(250)
  assert.deepEqual(await order('To do'), [B, A], 'reordered by mouse')
  await drag(card('To do', A), col('Doing').getByLabel('Add a task to Doing')); await card('Doing', A).waitFor()
  const grip = col('To do').getByRole('button', { name: `Drag ${B}` })
  await grip.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(150); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(350); await page.keyboard.press('Space'); await card('Doing', B).waitFor()
  const before = await order('Doing'), top = before[0]
  await col('Doing').getByRole('button', { name: `Drag ${top}` }).focus(); await page.keyboard.press('Space'); await page.waitForTimeout(150); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(350); await page.keyboard.press('Space'); await page.waitForTimeout(400)
  assert.deepEqual(await order('Doing'), before.toReversed(), 'reordered by keyboard')
  await page.reload(); await card('Doing', A).waitFor(); assert.deepEqual(await order('Doing'), before.toReversed(), 'order is kept')

  // menu move to Done, then un-done with the tick
  await card('Doing', A).getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Move to Done' }).click(); await card('Done', A).waitFor()
  assert.equal(await card('Done', A).getByRole('checkbox').getAttribute('aria-checked'), 'true')
  await card('Done', A).getByRole('checkbox').click(); await card('To do', A).waitFor()

  // clearing Done only touches what the filters show
  const C = `Oil machine ${id}`
  await page.getByLabel('Add a task to Done').fill(C); await page.keyboard.press('Enter'); await card('Done', C).waitFor()
  await page.getByLabel('Search tasks').fill(C); await page.getByRole('button', { name: 'Clear done' }).click(); await page.getByRole('heading', { name: 'Clear 1 finished task?' }).waitFor(); await page.getByRole('dialog').getByRole('button', { name: 'Clear done' }).click()
  await page.getByText('No tasks match').waitFor(); await page.getByLabel('Search tasks').fill('')

  // edit, list view, search, trash and undo
  await card('To do', A).getByRole('button', { name: A, exact: true }).click()
  await page.getByLabel('Due (optional)').fill('2020-02-29'); await page.getByRole('dialog').getByLabel('Priority').selectOption('high'); await page.getByRole('button', { name: 'Save task' }).click(); await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'List', exact: true }).click(); await card('Late', A).waitFor(); await card('No date', B).waitFor()
  await page.getByLabel('Search tasks').fill(id); assert.equal(await page.locator('[data-task]').count(), 2)
  await page.getByLabel('Search tasks').fill(`${id} nothing`); await page.getByText('No tasks match').waitFor(); await page.getByRole('button', { name: 'Clear filters' }).click()
  await card('Late', A).getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Delete' }).click(); await card('Late', A).waitFor({ state: 'detached' })
  await page.getByRole('status').locator('div').filter({ hasText: `Moved "${A}"` }).getByRole('button', { name: 'Undo' }).click(); await card('Late', A).waitFor()
  for (const [c, t] of [['Late', A], ['No date', B]]) { await card(c, t).getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Delete' }).click(); await card(c, t).waitFor({ state: 'detached' }) }
  assert.deepEqual(problems, [])
}

async function calendar({ page, go, problems }, id) {
  const cell = (d) => page.getByRole('gridcell').filter({ has: page.locator(`[data-day="${d}"]`) })
  const title = `Draping ${id}, "wool"`
  await go('/planner?tab=calendar&day=2031-12-29')
  await page.getByRole('heading', { name: 'December 2031' }).waitFor()
  // keyboard: into the next year, and back
  await page.locator('[data-day="2031-12-29"]').focus()
  for (const k of ['ArrowDown', 'ArrowLeft']) await page.keyboard.press(k)
  await page.getByRole('heading', { name: 'January 2032' }).waitFor()
  assert.equal(await page.evaluate(() => document.activeElement.dataset.day), '2032-01-04')
  await page.keyboard.press('PageUp'); assert.equal(await page.evaluate(() => document.activeElement.dataset.day), '2031-12-04')

  // weekly classes: count shown first, then separate rows across the year end
  await cell('2031-12-22').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Class', exact: true }).click(); await dialog.getByLabel('What is it?').fill(title); await dialog.getByLabel('Time (optional)').fill('23:30')
  await dialog.getByRole('switch', { name: /Repeat/ }).check(); await dialog.getByLabel('How many weeks').fill('3'); await dialog.getByText(/^Adds 3 classes/).waitFor()
  await dialog.getByRole('button', { name: 'Add 3 classes' }).click(); await dialog.waitFor({ state: 'detached' })
  for (const d of ['2031-12-22', '2031-12-29', '2032-01-05']) if (d < '2032-01-05') await cell(d).getByRole('button', { name: new RegExp(id) }).waitFor()

  // drag to another day, then reload
  const a = await cell('2031-12-29').getByRole('button', { name: new RegExp(id) }).boundingBox(), b = await cell('2031-12-24').boundingBox()
  await page.mouse.move(a.x + 40, a.y + 8); await page.mouse.down(); await page.mouse.move(a.x + 60, a.y, { steps: 4 }); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 }); await page.waitForTimeout(100); await page.mouse.up()
  await cell('2031-12-24').getByRole('button', { name: new RegExp(id) }).waitFor()
  await page.waitForTimeout(400); await page.reload(); await cell('2031-12-24').getByRole('button', { name: new RegExp(id) }).waitFor()

  const ics = await read(page, () => page.getByRole('button', { name: 'Export', exact: true }).click())
  assert.ok(ics.includes('DTSTART:20311224T233000\r\nDTEND:20311225T003000\r\n'), 'timed event rolls past midnight')
  assert.ok(ics.includes(`SUMMARY:Draping ${id}\\, "wool"`), 'commas are escaped')
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics))

  // reschedule by the date field, mark done, then trash everything
  await cell('2031-12-24').getByRole('button', { name: new RegExp(id) }).click(); await dialog.getByLabel('Date', { exact: true }).fill('2031-12-23'); await dialog.getByRole('switch', { name: 'Done' }).check(); await dialog.getByRole('button', { name: 'Save changes' }).click()
  await cell('2031-12-23').getByRole('button', { name: new RegExp(`done.*${id}`) }).waitFor()
  for (const d of ['2031-12-22', '2031-12-23', '2032-01-05']) { if (d.startsWith('2032')) await page.getByRole('button', { name: 'Next month' }).click(); const chip = cell(d).getByRole('button', { name: new RegExp(id) }); await chip.click(); await dialog.getByRole('button', { name: 'Delete' }).click(); await chip.waitFor({ state: 'detached' }) }
  assert.deepEqual(problems, [])
}

async function time({ page, go, problems, overflow }, id) {
  const note = `=Pad stitching ${id}`, start = new Date(); start.setDate(start.getDate() - 8); start.setHours(23, 0, 0, 0); const end = new Date(start.getTime() + 3 * 3_600_000)
  await go('/planner?tab=time'); await page.getByRole('button', { name: 'Add past time' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Started').fill(field(start)); await dialog.getByLabel('Ended').fill(field(new Date(start.getTime() - 60_000))); await dialog.getByLabel('What you worked on (optional)').fill(note); await dialog.getByRole('button', { name: 'Add entry' }).click()
  await dialog.getByText('The end has to be after the start.').waitFor()
  await dialog.getByLabel('Ended').fill(field(end)); await dialog.getByText('3 h 00, shared across midnight').waitFor(); await dialog.getByRole('button', { name: 'Add entry' }).click(); await dialog.waitFor({ state: 'detached' })
  const row = page.locator('li').filter({ hasText: note }).filter({ hasText: 'Runs past midnight' })
  await row.getByText('1 h 00').waitFor()
  await page.getByRole('button', { name: 'Export time' }).click()
  const csv = await read(page, () => page.getByRole('menuitem', { name: 'Export everything' }).click())
  assert.ok(csv.includes(`,180,3,,'${note}\r\n`), 'exported and formula disarmed')
  assert.deepEqual(await overflow(), [])
  await row.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300) // menus close when the page scrolls
  await row.getByRole('button', { name: /^More for/ }).click(); await page.getByRole('menuitem', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Delete entry' }).click(); await row.waitFor({ state: 'detached' })
  assert.deepEqual(problems, [])
}

export default async function (open) {
  const run = async (options, flow) => { const s = await open(options); try { await flow(s, tag()) } finally { await s.close() } }
  const results = await Promise.allSettled([run({}, tasks), run({}, calendar), run({ mobile: true, width: 390, height: 844, theme: 'dark' }, time)])
  const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason)
  if (failed.length) throw failed.length === 1 ? failed[0] : new AggregateError(failed, failed.map((f) => f.message).join('\n'))
}

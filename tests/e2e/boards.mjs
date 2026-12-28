// Mood boards and inspiration: make, edit, undo, reload, export, duplicate, trash.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

/** A two-colour PNG drawn in the page, so no picture files are needed. */
const picture = (page, a, b, w, h, name) => page.evaluate(async ([a, b, w, h, name]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d'); x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b; x.fillRect(0, 0, w / 2, h)
  return { name, mimeType: 'image/png', data: c.toDataURL('image/png').split(',')[1] }
}, [a, b, w, h, name]).then((f) => ({ name: f.name, mimeType: f.mimeType, buffer: Buffer.from(f.data, 'base64') }))

export default async function (open) { await Promise.all([boards(open), inspiration(open)]) }

async function boards(open) {
  const t = await open(), { page } = t, id = Date.now().toString(36), title = `Test board ${id}`
  const items = page.locator('[data-item]'), pics = page.locator('[data-item][data-kind=image]'), saved = () => page.getByText('Saved', { exact: true }).waitFor()
  const button = (name) => page.getByRole('button', { name, exact: true })
  const boxOf = async (l) => { const b = await l.boundingBox(); assert(b); return b }
  const drag = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 }) }
  try {
    // Make a board from the "new" link, with pictures of three shapes.
    await t.go('/boards?new=1')
    await page.getByLabel('Title').fill(title)
    await page.getByRole('dialog').getByRole('button', { name: 'Make board' }).click()
    await page.locator('[data-surface]').waitFor()
    await page.getByLabel('Pictures for the board').setInputFiles([await picture(page, '#b3212f', '#f4efe6', 300, 400, 'a.png'), await picture(page, '#3a6ea8', '#1c1a1d', 500, 300, 'b.png'), await picture(page, '#3f8a5a', '#f0c23a', 300, 300, 'c.png')])
    await pics.nth(2).waitFor(); await saved(); assert.equal(await pics.count(), 3)

    // Notes, headings and colours. A new note opens for typing.
    await page.keyboard.press('Escape'); await button('Note').click()
    await page.getByLabel('Note text').fill('Pleats like wet slate'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    await button('Heading').click(); await page.getByLabel('Heading text').fill('Slate'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    await button('Colour').click(); await page.getByLabel('Colour code').fill('#123abc'); await page.getByLabel('Name', { exact: false }).last().fill('Ink blue'); await button('Add chip').click()
    assert.equal(await items.count(), 6)

    // Drag, resize in proportion, nudge, and undo each.
    await page.keyboard.press('Escape')
    const first = pics.first(), was = await boxOf(first)
    await drag({ x: was.x + 30, y: was.y + 30 }, { x: was.x - 40, y: was.y + 75 }); await page.mouse.up()
    let now = await boxOf(first); assert(Math.abs(now.x - was.x + 70) < 9 && Math.abs(now.y - was.y - 45) < 9, 'dragging moves the picture')
    const knob = await boxOf(page.locator('[data-handle="1,1"]')), c = { x: knob.x + 18, y: knob.y + 18 }
    await drag(c, { x: c.x + 45, y: c.y + 60 }); await page.mouse.up()
    const big = await boxOf(first); assert(big.width > now.width + 25, 'resizing grows'); assert(Math.abs(big.width / big.height - now.width / now.height) < 0.02, 'pictures keep their proportions')
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); assert((await boxOf(first)).x > big.x)
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z')
    now = await boxOf(first); assert(Math.abs(now.x - was.x) < 1 && Math.abs(now.width - was.width) < 1, 'undo restores place and size')
    await page.keyboard.press('Control+Shift+z'); assert(Math.abs((await boxOf(first)).x - was.x) > 5, 'redo'); await page.keyboard.press('Control+z')

    // Copy, paste, duplicate, delete, select all, tidy.
    await first.click(); await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v')
    await page.waitForFunction(() => document.querySelectorAll('[data-item]').length === 7)
    await page.keyboard.press('Control+d'); await page.waitForFunction(() => document.querySelectorAll('[data-item]').length === 8)
    await page.keyboard.press('Delete'); assert.equal(await items.count(), 7)
    await page.keyboard.press('Control+a'); assert.equal(await page.locator('[data-item][data-selected]').count(), 7); await page.keyboard.press('Escape')
    await button('Tidy up').click()
    const placed = await Promise.all((await pics.all()).map(boxOf))
    for (const [i, a] of placed.entries()) for (const b of placed.slice(i + 1)) assert(a.x + a.width < b.x + 1 || b.x + b.width < a.x + 1 || a.y + a.height < b.y + 1 || b.y + b.height < a.y + 1, 'tidied pictures never overlap')

    // Colours from a picture go to the palette, then everything survives a reload.
    await first.click(); await button('Colours').click(); await page.getByRole('dialog').getByRole('listitem').first().waitFor(); await button('Save to palette').click()
    await page.getByRole('region', { name: 'Board palette' }).waitFor()
    await saved(); await page.reload(); await items.nth(6).waitFor()
    assert.equal(await items.count(), 7); await page.getByText('Pleats like wet slate').waitFor(); assert(await page.getByRole('region', { name: 'Board palette' }).getByRole('listitem').count() >= 2)
    const [file] = await Promise.all([page.waitForEvent('download'), button('Export PNG').click()])
    const png = await readFile(await file.path()); assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert(png.readUInt32BE(16) > 600, 'exported at double size')

    // Changes made just before leaving are kept. Duplicate, trash and undo from the list.
    await pics.first().click(); await page.keyboard.press('Delete'); await page.getByRole('link', { name: 'All boards' }).click()
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
    await button(`Options for ${title}`).click(); await page.getByRole('menuitem', { name: 'Duplicate' }).click()
    await page.getByRole('link', { name: `${title} copy` }).first().click(); await items.nth(5).waitFor(); assert.equal(await items.count(), 6)
    await page.waitForFunction(() => [...document.querySelectorAll('[data-item][data-kind=image] img')].filter((i) => i.naturalWidth > 0).length === 3)
    await button('Board options').click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await page.getByRole('heading', { name: title, exact: true }).waitFor(); assert.equal(await page.getByRole('heading', { name: `${title} copy` }).count(), 0)
    await button('Undo').click(); await page.getByRole('heading', { name: `${title} copy` }).waitFor()

    assert.deepEqual(await t.overflow(), []); assert.deepEqual(t.problems, [])
  } catch (e) { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT }); throw e } finally { await t.close() }
}

async function inspiration(open) {
  const t = await open(), { page } = t, id = `i${Date.now().toString(36)}`, title = `Inspired board ${id}`
  const button = (name) => page.getByRole('button', { name, exact: true })
  try {
    // Add two, edit one, filter, view, and place on a new board.
    await t.go('/boards?view=inspiration')
    await page.getByLabel('Pictures to save').setInputFiles([await picture(page, '#7c4b9a', '#7c4b9a', 300, 420, `Plum ${id}.png`), await picture(page, '#e27b2c', '#e27b2c', 400, 300, `Amber ${id}.png`)])
    await button(`Open Plum ${id}`).waitFor(); await button(`Open Amber ${id}`).waitFor()
    await page.getByLabel('Search inspiration').fill(id) // brings both to the top, so opening the menu does not scroll the page and close it
    await button(`Options for Plum ${id}`).click(); await page.getByRole('menuitem', { name: 'Edit details' }).click()
    const form = page.getByRole('dialog'), url = form.getByLabel('Where it came from', { exact: false })
    await form.getByLabel('Tags', { exact: false }).first().fill(`t${id}, plum`); await url.fill('javascript:alert(1)'); await button('Save details').click()
    await form.getByText('Use a web address').waitFor(); await url.fill('example.com/plum'); await button('Save details').click(); await form.waitFor({ state: 'detached' })
    const link = page.getByRole('link', { name: 'example.com' }).first(); assert.equal(await link.getAttribute('href'), 'https://example.com/plum'); assert.equal(await link.getAttribute('rel'), 'noopener noreferrer')
    await button('Purple').click(); assert.equal(await button(`Open Amber ${id}`).count(), 0); await button('Purple').click()
    await page.getByRole('button', { name: /^Open (Amber|Plum) / }).first().click() /* they upload side by side, so either can be the newest */; await page.getByText('1 of 2').waitFor(); await page.keyboard.press('ArrowRight'); await page.getByText('2 of 2').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Add to board' }).click()
    const add = page.getByRole('dialog').last(); await add.getByLabel('Board', { exact: true }).selectOption('new'); await add.getByLabel('Name for the new board').fill(title); await button('Make board and add').click(); await page.getByText(`Added to ${title}`).waitFor()
    await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Boards', exact: true }).click(); await page.getByRole('link', { name: title, exact: true }).first().click()
    await page.locator('[data-item][data-kind=image]').waitFor()
    assert.deepEqual(await t.overflow(), []); assert.deepEqual(t.problems, [])
  } catch (e) { if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT }); throw e } finally { await t.close() }
}

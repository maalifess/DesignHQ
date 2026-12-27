// Sketchbook: draw, erase, undo, layers, autosave and reload with a pixel comparison, then the gallery's own actions.
import assert from 'node:assert/strict'

export default async function (open) {
  const s = await open(), { page } = s, name = `Draw test ${Date.now().toString(36)}`
  try {
    await s.go('/sketchbook/new')
    await page.getByRole('button', { name: 'Walking' }).click()
    await page.getByRole('button', { name: 'Start drawing' }).click()
    const area = page.getByRole('img', { name: /Drawing area/ }), box = await area.boundingBox()
    const mx = Math.round(box.x + box.width / 2), my = Math.round(box.y + box.height / 2)
    const drag = async (x, y, step, n = 20) => { await page.mouse.move(mx + x, my + y); await page.mouse.down(); for (let i = 1; i <= n; i++) { const [dx, dy] = step(i); await page.mouse.move(mx + x + dx, my + y + dy) } await page.mouse.up() }
    const wave = (x, y) => drag(x, y, (i) => [i * 8, Math.sin(i / 2.5) * 26])
    const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))))
    const shot = async () => { await page.mouse.move(mx, 20); await settle(); return (await page.screenshot({ clip: { x: mx - 230, y: my - 340, width: 460, height: 680 } })).toString('base64') }
    /** How many pixels differ clearly between two screenshots. */
    const differ = (a, b) => page.evaluate(async ([a, b]) => {
      const px = async (d) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data }
      const [p, q] = [await px(a), await px(b)]; let n = 0
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 24) n++
      return n
    }, [a, b])
    const key = (k) => page.keyboard.press(k)
    const saved = async () => { await page.waitForTimeout(150); await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 12000 }) }

    const blank = await shot()
    await key('p'); await wave(-80, -240)
    await key('i'); await wave(-80, -160)
    await key('m'); await wave(-80, -70)
    const drawn = await shot()
    assert.ok(await differ(blank, drawn) > 1500, 'strokes show')
    await key('e'); await drag(0, -120, (i) => [0, i * 6])
    const erased = await shot()
    assert.ok(await differ(drawn, erased) > 300, 'the eraser removes ink')
    await key('Control+z'); assert.ok(await differ(await shot(), drawn) < 5, 'undo brings the ink back')
    await key('Control+Shift+z'); assert.ok(await differ(await shot(), erased) < 5, 'redo erases again')

    // Shapes, mirror, text, a measurement and a second layer.
    await key('r'); await drag(-150, 60, (i) => [i * 3, i * 2])
    await key('s'); await key('p'); await wave(20, 150); await key('s')
    await key('c'); await drag(-150, 220, (i) => [i * 5, 0]); await page.mouse.move(mx - 100, my + 180); await page.mouse.down(); await page.mouse.up()
    await key('d'); await drag(60, 240, (i) => [i * 5, 0]); await page.getByLabel('Label').fill('Hem 92 cm'); await page.getByRole('button', { name: 'Add measurement' }).click()
    await page.getByRole('button', { name: 'Layers', exact: true }).click(); await page.getByRole('button', { name: 'Add layer' }).click()
    await key('t'); await page.mouse.click(mx - 190, my - 290); await page.getByLabel('Text', { exact: true }).fill('Silk crepe'); await page.getByRole('button', { name: 'Add text' }).last().click()
    await page.getByRole('textbox', { name: 'Sketch title' }).fill(name)
    await key('Enter'); await key('p')
    await saved()
    const id = page.url().split('/').pop()
    assert.match(id, /^[0-9a-f-]{36}$/, 'the address gets the real id')
    // Drawing straight after the address changed must not lose anything.
    await wave(-80, 280)
    const before = await shot()
    await saved()
    await page.reload(); await area.waitFor(); await page.waitForTimeout(250)
    await key('p')
    const lost = await differ(before, await shot())
    assert.ok(lost < 25, `strokes survive a reload (${lost} pixels differ)`)
    assert.equal(await page.getByRole('textbox', { name: 'Sketch title' }).inputValue(), name)

    // Leaving at once still saves the last stroke.
    await key('i'); await wave(-80, 20)
    const last = await shot()
    await page.getByRole('link', { name: 'Back to the sketchbook' }).click()
    await page.getByRole('link', { name: `Open ${name}`, exact: true }).click(); await area.waitFor(); await page.waitForTimeout(250)
    const lostOnLeave = await differ(last, await shot())
    assert.ok(lostOnLeave < 25, `leaving saves the last stroke (${lostOnLeave} pixels differ)`)
    await page.getByRole('button', { name: 'Download' }).click()
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PNG' }).click()])
    assert.equal(file.suggestedFilename(), `${name}.png`)
    await page.getByRole('link', { name: 'Back to the sketchbook' }).click()

    // Gallery: find, favourite, duplicate, trash and undo.
    await page.getByLabel('Search sketches').fill(name)
    const more = (n) => page.getByRole('button', { name: `More for ${n}`, exact: true })
    await more(name).click(); await page.getByRole('menuitem', { name: 'Add to favourites' }).click()
    await page.getByRole('button', { name: `Remove ${name} from favourites` }).waitFor()
    await more(name).click(); await page.getByRole('menuitem', { name: 'Duplicate' }).click()
    await more(`${name} copy`).click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await more(`${name} copy`).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Undo' }).click(); await more(`${name} copy`).waitFor()
    for (const n of [`${name} copy`, name]) { await more(n).click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click(); await more(n).waitFor({ state: 'detached' }) }
    assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}

// Hangers swing the way the pointer pushes them, and finish after it has gone.
import assert from 'node:assert/strict'

export default async function (open) {
  const s = await open(), { page } = s
  try {
    await page.waitForTimeout(6500) // the arrival swing settles first
    const box = await page.locator('article .sway').first().boundingBox(), y = box.y + box.height * 0.6, left = box.x - 60, right = box.x + box.width + 40
    const pass = async (from, to) => {
      await page.mouse.move(from, y)
      await page.waitForFunction(() => !parseFloat(document.querySelector('article .sway').style.rotate), null, { timeout: 7000 })
      await page.evaluate(() => { const el = document.querySelector('article .sway'); window.log = []; const f = () => { window.log.push([parseFloat(el.style.rotate) || 0, el.matches(':hover')]); if (!window.stop) requestAnimationFrame(f) }; window.stop = false; f() })
      for (let i = 1; i <= 12; i++) { await page.mouse.move(from + ((to - from) * i) / 12, y); await page.waitForTimeout(12) }
      await page.waitForTimeout(1500)
      const log = await page.evaluate(() => { window.stop = true; return window.log }), gone = log.findLastIndex((l) => l[1]), after = log.slice(gone + 1).map((l) => l[0])
      assert.ok(Math.max(...after.map(Math.abs)) > 0.5, 'it keeps swinging once the pointer has left')
      assert.ok(Math.max(...log.slice(1).map((l, i) => Math.abs(l[0] - log[i][0]))) < 1.5, 'it never jumps')
      return Math.sign(log.find((l) => l[0])[0])
    }
    const one = await pass(left, right), two = await pass(right, left)
    assert.equal(one, -1, 'pushed to the right, the hem goes right'); assert.equal(two, 1, 'pushed to the left, the hem goes left')
    assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}

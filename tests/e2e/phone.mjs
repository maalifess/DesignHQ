import assert from 'node:assert/strict'
// On a phone, both ways up: everything is big enough to tap, nothing is cut off, the pieces made for small screens work, and it can go on the home screen.

/** What a finger would miss (less than 32 px of it answers) and rows of choices that don't fit. */
const look = () => {
  const missed = new Set(), clipped = []
  for (const e of document.querySelectorAll('main :is(a[href], button, input, select, textarea, summary), nav :is(a, button)')) {
    if (e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.sr-only') || (e.tagName === 'A' && e.closest('p'))) continue
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 60), label = e.closest('label')
    const mine = (d) => { const t = document.elementFromPoint(x, y + d); return Boolean(t) && (e.contains(t) || Boolean(label?.contains(t))) }
    if (!mine(0)) continue
    let up = 0, down = 0
    while (up < 32 && mine(-up - 1)) up++
    while (down < 32 && mine(down + 1)) down++
    if (up + down + 1 < 32) missed.add(`${up + down + 1} px: ${(e.getAttribute('aria-label') || e.innerText || e.tagName).trim().slice(0, 40)}`)
  }
  for (const g of document.querySelectorAll('main [role=group]')) if (g.getAttribute('aria-label') !== 'Colour' && g.checkVisibility() && g.scrollWidth > g.clientWidth + 1) clipped.push(`${g.getAttribute('aria-label')} ${g.clientWidth} of ${g.scrollWidth}`)
  scrollTo(0, 0)
  return { missed: [...missed], clipped }
}

async function upright(open) {
  const s = await open({ width: 360, height: 740, mobile: true }), { page } = s
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const main = page.locator('main'), button = (name) => main.getByRole('button', { name, exact: true }), more = page.getByRole('button', { name: 'More', exact: true }).last()
    await s.go('/collections'); await main.getByRole('link', { name: /Monsoon/ }).first().click(); await page.waitForURL(/collections\/./)
    const collection = new URL(page.url()).pathname

    for (const p of ['/', '/collections', collection, `${collection}?tab=work`, '/sketchbook', '/boards', '/boards?view=inspiration', '/notes', '/planner', '/planner?tab=calendar', '/patterns', '/fit-book', '/materials', '/tools', '/settings?section=preferences', '/settings?section=appearance']) {
      await s.go(p); await main.locator('h1, h2').first().waitFor(); await page.waitForLoadState('networkidle')
      assert.deepEqual(await page.evaluate(look), { missed: [], clipped: [] }, p)
      assert.deepEqual(await s.overflow(), [], `sideways scroll on ${p}`)
    }

    // The menu shows where you are, also on the pages that live behind More.
    assert.notEqual(await more.getAttribute('data-here'), null, 'More is lit on Settings')
    await s.go('/planner'); await main.locator('h1').waitFor()
    assert.equal(await more.getAttribute('data-here'), null, 'and not on the planner')

    // Filters fold away, and say so when one is still on.
    await s.go('/materials'); await main.getByText('Pattern paper').waitFor()
    assert.equal(await main.getByLabel('Filter by kind').isVisible(), false)
    await button('Show filters').click(); await main.getByLabel('Filter by kind').selectOption({ label: 'Fabric' })
    await main.getByText('Pattern paper').waitFor({ state: 'detached' })
    await button('Hide filters').click()
    assert.match(await button('Show filters').getAttribute('class'), /bg-blush/, 'a filter that is on can be seen while folded')

    // Nine stages fit across, the current one is written out, and the PDFs are in the menu.
    await s.go(collection)
    await page.getByTitle('Set stage to Fabric').click(); await main.getByText('Fabric, stage 4 of 9').waitFor()
    await page.getByTitle('Set stage to Sampling').click(); await main.getByText('Sampling, stage 6 of 9').waitFor()
    await button('Collection options').first().click(); await page.getByRole('menuitem', { name: 'Tech pack PDF' }).waitFor(); await page.keyboard.press('Escape')

    // A pop-up shows its buttons whole.
    await s.go('/collections?new=1'); await whole(page)

    // The browser offers to install it: the menu and Settings pass that on, once.
    await s.go('/settings?section=preferences'); await main.getByText('On your phone’s home screen').waitFor()
    await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.asked = (window.asked ?? 0) + 1 }; dispatchEvent(e) })
    await more.click(); await page.getByRole('dialog').getByRole('button', { name: 'Get the app' }).click()
    await page.waitForFunction(() => window.asked === 1)
    await page.evaluate(() => dispatchEvent(new Event('appinstalled')))
    await main.getByText('On your phone’s home screen').waitFor({ state: 'detached' })
    const sizes = await page.evaluate(async () => {
      const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json()
      const size = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(`${i.naturalWidth}x${i.naturalHeight}`); i.onerror = () => ok('missing'); i.src = src })
      return Promise.all([...m.icons.map(async (i) => [i.sizes, await size(i.src)]), ['180x180', await size(document.querySelector('link[rel=apple-touch-icon]').href)]])
    })
    for (const [said, is] of sizes) assert.equal(is, said, 'icons are the size they say')
    assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}

/** The pop-up fits the screen and nothing at its foot is cut off. */
async function whole(page) {
  const d = page.getByRole('dialog'); await d.locator('footer button').last().waitFor()
  const { box, foot, tall } = await d.evaluate((e) => { const b = e.getBoundingClientRect(), f = e.querySelector('footer').getBoundingClientRect(); return { box: [b.top, b.bottom], foot: f.bottom, tall: innerHeight } })
  assert.ok(box[0] >= 0 && box[1] <= tall && foot <= box[1] + 0.5, `pop-up ${box} with its foot at ${foot} on a screen ${tall} tall`)
}

async function sideways(open) {
  const s = await open({ width: 740, height: 360, mobile: true }), { page } = s
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const main = page.locator('main'), bar = await page.getByRole('navigation', { name: 'Main' }).last().boundingBox()
    assert.ok(bar.x === 0 && bar.width < 90 && bar.height === 360, 'the menu moves to the side')
    for (const p of ['/', '/planner', '/materials', '/boards', '/fit-book']) {
      await s.go(p); await main.locator('h1, h2').first().waitFor(); await page.waitForLoadState('networkidle')
      assert.deepEqual(await page.evaluate(look), { missed: [], clipped: [] }, p); assert.deepEqual(await s.overflow(), [], p)
      const { x } = await main.locator('h1').first().boundingBox(); assert.ok(x >= bar.width, `${p} starts beside the menu`)
    }
    await s.go('/collections?new=1'); await whole(page)
    // A board fills what is left, so a finger on it moves the board and never the page.
    await s.go('/boards'); await main.getByRole('link', { name: 'Monsoon mood' }).first().click(); await page.locator('[data-surface]').waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'the board page does not scroll')
    assert.ok((await page.locator('[data-surface]').boundingBox()).height > 180, 'and there is room to work')
    assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}
/** Signing in with the phone sideways: the rail hangs beside the form, so the first button is on the screen without scrolling. */
async function door(open) {
  const s = await open({ width: 740, height: 360, mobile: true, signIn: false }), { page } = s
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' }); await s.go('/')
    const google = await page.getByRole('button', { name: 'Continue with Google' }).boundingBox(), wall = await page.locator('.wall').boundingBox()
    assert.ok(google.y + google.height < 360, 'the first button shows without scrolling'); assert.ok(wall.height === 360 && wall.x + wall.width <= google.x, 'the rail is beside the form')
    assert.deepEqual(await s.overflow(), []); assert.deepEqual(s.problems, [])
  } finally { await s.close() }
}
export default async (open) => { const r = await Promise.allSettled([upright(open), sideways(open), door(open)]); for (const x of r) if (x.status === 'rejected') throw x.reason }

// Two people, one site: a full studio next to a new one. Nothing shows across, and a backup carries everything over as copies.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ownStudio } from './kit.mjs'

const PAGES = ['/', '/collections', '/sketchbook', '/boards', '/boards?tab=inspiration', '/notes', '/planner', '/planner?tab=calendar', '/planner?tab=time', '/patterns', '/fit-book', '/materials', '/portfolio', '/settings?section=trash']

export default async function (open) {
  const { app, stop } = await ownStudio(5192, { empty: false })
  let s, her
  try {
    her = await open({ app })
    await her.go('/settings?section=backup')
    const save = async (p) => { const dl = p.waitForEvent('download'); await p.getByRole('button', { name: 'Download backup' }).click(); return readFile(await (await dl).path()) }
    const backup = await save(her.page), all = JSON.parse(backup)
    // Every title and name she has given anything.
    const hers = [...new Set(Object.entries(all.tables).filter(([t]) => t !== 'profiles').flatMap(([, rows]) => rows.map((r) => r.title ?? r.name)).filter(Boolean))]
    assert.ok(hers.length > 30, 'the sample studio has something to leak')
    const clean = async (p) => { const text = await p.locator('body').innerText(); return hers.filter((h) => text.includes(h)) }

    s = await open({ signIn: false })
    const { page } = s, b = (name) => page.getByRole('button', { name, exact: true }), go = (p) => page.goto(app + p)
    await page.goto(app); await b('Create an account').click()
    await page.getByLabel('Email').fill('zoya@example.test'); await page.getByLabel('Password', { exact: true }).fill('long-enough-pw'); await b('Create account').click()
    await b('Let’s begin').click(); await page.getByLabel('Your name').fill('Zoya'); await b('Back').click(); await b('Skip the questions').click()
    await page.getByRole('link', { name: 'Zoya’s Atelier, home' }).waitFor()
    // Not on any page, and not by a direct link either. Three tabs at a time.
    const look = PAGES.map((path) => [path, true]), links = [['collections', all.tables.projects], ['sketchbook', all.tables.sketches], ['boards', all.tables.moodboards], ['patterns', all.tables.patterns], ['fit-book', all.tables.fit_profiles], ['notes', all.tables.notes]]
    look.push(...links.map(([path, rows]) => [`/${path}/${rows[0].id}`, false]))
    const seen = []
    await Promise.all([0, 1, 2].map(async () => {
      const tab = await s.context.newPage()
      for (let next; (next = look.shift()); ) {
        const [path, heading] = next
        await tab.goto(app + path); if (heading) await tab.getByRole('heading', { level: 1 }).first().waitFor()
        await tab.waitForLoadState('networkidle')
        assert.ok((await tab.locator('main').innerText()).trim(), `${path} shows something`)
        assert.deepEqual(await clean(tab), [], path); seen.push(path)
      }
      await tab.close()
    }))
    assert.equal(seen.length, PAGES.length + links.length)
    await go('/'); await page.getByRole('heading', { level: 1 }).waitFor(); await page.keyboard.press('Control+k'); await page.getByRole('combobox', { name: 'Search the studio' }).fill('monsoon'); await page.getByText('Nothing matches').waitFor(); await page.keyboard.press('Escape')

    // Her backup, brought into this studio.
    await go('/settings?section=backup')
    await page.getByText('Last downloaded').waitFor({ timeout: 300 }).then(() => assert.fail('that was someone else’s backup'), () => {})
    const choose = () => page.getByLabel('Backup file').setInputFiles({ name: 'hers.json', mimeType: 'application/json', buffer: backup })
    await choose(); await page.getByText('This was made in another account').waitFor()
    const total = Object.entries(all.tables).reduce((n, [t, r]) => n + (t === 'profiles' ? 0 : r.length), 0)
    await b(`Add ${total} items`).click()
    await page.getByText(`Added ${total} items and put back ${all.files.length} files.`).waitFor({ timeout: 30_000 }).catch(async () => assert.fail(`Restore said: ${(await page.locator('main').innerText()).slice(-500)}`))
    await choose(); await page.getByText('Everything in this backup is already here.').waitFor() // twice adds nothing twice
    const now = JSON.parse(await save(page))
    for (const [t, rows] of Object.entries(all.tables)) {
      if (t === 'profiles') continue
      assert.equal(now.tables[t].length, rows.length, t)
      assert.ok(!rows.some((r) => now.tables[t].some((n) => n.id === r.id)), `${t} are copies`)
    }
    const looks = now.tables.looks, monsoon = now.tables.projects.find((p) => /Monsoon/.test(p.title))
    assert.ok(looks.length && looks.every((l) => l.project_id === monsoon.id), 'looks are in the right collection')
    assert.ok(now.tables.sketches.find((x) => x.title === 'Cape study').look_id === looks.find((l) => l.name === 'Cape and column dress').id, 'a sketch still belongs to its look')
    assert.equal(now.files.length, all.files.length)
    assert.ok(!now.files.some((f) => all.files.some((x) => x.path === f.path)), 'files are copies too')
    const board = now.tables.moodboards.find((m) => m.items.length)
    assert.ok(board.items.filter((i) => i.path).every((i) => now.files.some((f) => f.path === i.path)), 'boards point at the copied pictures')
    await go(`/collections/${monsoon.id}`); await page.getByRole('heading', { name: 'Monsoon Wedding Guest' }).waitFor()
    await page.waitForFunction(() => { const i = [...document.querySelectorAll('main img')]; return i.length > 2 && i.every((x) => x.complete && x.naturalWidth) })

    // What one of them does to the copy leaves the other's alone, on screen and after a reload.
    await her.go('/collections'); await her.page.getByText('Monsoon Wedding Guest').first().waitFor()
    const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.endsWith('-auth-token')))).access_token)
    const api = await page.evaluate(() => new URL(performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/rest/v1/'))).origin), headers = { authorization: `Bearer ${token}`, apikey: 'local', 'content-type': 'application/json', prefer: 'return=representation' }
    assert.equal((await (await fetch(`${api}/rest/v1/projects?id=eq.${monsoon.id}`, { method: 'DELETE', headers })).json()).length, 1)
    assert.equal((await (await fetch(`${api}/rest/v1/projects?id=eq.${all.tables.projects.find((p) => /Monsoon/.test(p.title)).id}`, { method: 'DELETE', headers })).json()).length, 0, 'hers can’t be deleted from here')
    await her.page.reload(); await her.page.getByText('Monsoon Wedding Guest').first().waitFor()

    // Work the first version left in this browser may already be in the other studio, under the same id.
    const taken = all.tables.projects.find((p) => p.title === 'Velvet Study')
    await page.evaluate((id) => localStorage.setItem('ariba_atelier_store', JSON.stringify({ state: { projects: [{ id, title: 'Left behind', stageNum: 1 }], notes: [{ id: crypto.randomUUID(), collectionId: id, title: 'Belongs to it', content: 'x' }] }, version: 0 })), taken.id)
    await go('/settings'); await page.getByRole('region', { name: 'Older work' }).waitFor({ timeout: 1500 }).catch(() => {})
    // Velvet Study came over with the backup, so only the note is new, and it finds the copy.
    await b('Bring in 1 item').click(); await page.getByRole('heading', { name: 'Brought in 1 item' }).waitFor()
    await go('/notes'); await page.getByText('Belongs to it').first().waitFor()
    assert.deepEqual([...s.problems, ...her.problems], [])
  } finally { await s?.close(); await her?.close(); stop() }
}

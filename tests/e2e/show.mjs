// Portfolio, public page, settings, trash, backup and old browser work.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ownStudio } from './kit.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64')
export default async function (open) {
  const tag = `show${Date.now().toString(36)}`, slug = `ariba-${tag}`
  // It empties the trash, so it can't share a studio with the other tests.
  const { app, stop } = await ownStudio(5193, { empty: false })
  const s = await open({ app }).catch((e) => { stop(); throw e })
  const { page, go, problems, overflow } = s
  const toast = (t) => page.getByText(t, { exact: true }).first().waitFor()
  const gone = () => page.getByRole('dialog').waitFor({ state: 'detached' })
  // An open menu closes when the page scrolls or gets shorter, so open it again if that happens.
  const choose = async (label, item) => {
    const b = page.getByRole('button', { name: label }), it = page.getByRole('menuitem', { name: item })
    for (let i = 0; ; i++) {
      await b.scrollIntoViewIfNeeded(); await page.waitForTimeout(120)
      try { if (!(await it.isVisible())) await b.click(); await it.click({ timeout: 1500 }); return } catch (e) { if (i === 4) throw e }
    }
  }
  let visitor
  try {
    // Two pieces: one by hand with an upload, one from a collection.
    await go('/portfolio?new=1')
    await page.getByRole('heading', { name: 'New piece' }).waitFor()
    await page.getByRole('button', { name: 'Add piece' }).last().click()
    await page.getByText('Give the piece a title.').waitFor()
    await page.getByLabel('Title').fill(`${tag} one`)
    await page.getByLabel('Year').fill('20'); await page.getByText('Use a four-digit year, such as 2026.').waitFor(); await page.getByLabel('Year').fill('2026')
    await page.getByLabel('Upload pictures').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }])
    await page.getByRole('button', { name: 'More for picture 2' }).waitFor()
    await page.getByLabel('Describe this picture').first().fill('First'); await page.getByLabel('Describe this picture').nth(1).fill('Second')
    await choose('More for picture 2', 'Use as cover')
    assert.equal(await page.getByLabel('Describe this picture').first().inputValue(), 'Second')
    await page.getByRole('button', { name: 'Add piece' }).last().click(); await toast('Piece added'); await gone()
    await page.getByRole('button', { name: 'From a collection' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Velvet Study/ }).click()
    assert.equal(await page.getByLabel('Title').inputValue(), 'Velvet Study')
    await page.getByLabel('Title').fill(`${tag} two`)
    await page.getByRole('button', { name: 'Add piece' }).last().click(); await page.getByRole('button', { name: `Edit ${tag} two` }).waitFor(); await gone()

    // Order by menu, by keyboard drag, and it is still so after a reload.
    const names = async () => (await page.locator('ol h2').allTextContents()).filter((t) => t.startsWith(tag)).map((t) => t.slice(tag.length + 1))
    const saved = () => page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('portfolio_pieces'))
    await Promise.all([saved(), choose(`More for ${tag} two`, 'Move earlier')])
    assert.deepEqual(await names(), ['two', 'one'])
    await page.getByRole('button', { name: `Reorder ${tag} two` }).focus()
    await page.keyboard.press('Space'); await page.waitForTimeout(250); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300)
    await page.getByText(/^show.* two is over place/).waitFor({ state: 'attached' })
    await page.keyboard.press('Escape'); await page.getByText(`${tag} two put back.`).waitFor({ state: 'attached' })
    const order = await names()
    await page.reload(); await page.getByRole('button', { name: `Edit ${tag} one` }).waitFor()
    assert.deepEqual(await names(), order)

    // Publish, and look at it signed out.
    await page.getByRole('button', { name: 'Page details' }).click()
    await page.getByLabel('Web address').fill('a'); await page.getByText('Use at least 3 letters or numbers.').waitFor(); await page.getByLabel('Web address').fill(slug)
    await page.getByLabel('Page title').fill(`${tag} studio`)
    await page.getByLabel('Public email').fill('not an email'); await page.getByText('That email address doesn’t look right.').waitFor(); await page.getByLabel('Public email').fill('hi@ariba.test')
    await page.getByLabel('Instagram').fill('https://evil.test/ariba'); await page.getByText('Use your Instagram name', { exact: false }).waitFor(); await page.getByLabel('Instagram').fill('instagram.com/ariba.atelier')
    await page.getByRole('button', { name: 'Save details' }).click(); await toast('Page details saved'); await gone()
    const publish = page.getByRole('switch', { name: 'Publish your page' })
    if (!(await publish.isChecked())) { await publish.click(); await toast('Page published') }
    visitor = await open({ signIn: false, app })
    await visitor.go(`/p/${slug}`)
    await visitor.page.getByRole('heading', { level: 1, name: `${tag} studio` }).waitFor()
    assert.equal(await visitor.page.locator('h1').count(), 1)
    assert.equal(await visitor.page.getByRole('link', { name: '@ariba.atelier on Instagram' }).getAttribute('href'), 'https://www.instagram.com/ariba.atelier/')
    const spread = visitor.page.getByRole('article', { name: `${tag} one` })
    const fileUrl = await spread.locator('img').first().getAttribute('src')
    await spread.getByRole('button').first().click()
    const viewer = visitor.page.getByRole('dialog', { name: 'Pictures' })
    await viewer.getByRole('img', { name: 'Second' }).waitFor(); await visitor.page.keyboard.press('ArrowRight'); await viewer.getByRole('img', { name: 'First' }).waitFor()
    await visitor.page.keyboard.press('Escape'); await viewer.waitFor({ state: 'detached' })
    assert.deepEqual(await visitor.overflow(), [])

    // Unpublish, then delete the pieces: the public copy goes too.
    await publish.click(); await toast('Page taken down')
    await visitor.page.reload(); await visitor.page.getByRole('heading', { name: 'This portfolio isn’t open right now' }).waitFor()
    assert.equal((await fetch(fileUrl)).status, 200)
    for (const n of ['one', 'two']) {
      await choose(`More for ${tag} ${n}`, 'Delete')
      await page.getByRole('button', { name: 'Delete piece' }).click(); await page.getByRole('button', { name: `Edit ${tag} ${n}` }).waitFor({ state: 'detached' })
    }
    for (let i = 0; i < 20 && (await fetch(fileUrl)).status === 200; i++) await page.waitForTimeout(100)
    assert.notEqual((await fetch(fileUrl)).status, 200)

    // Work left in the browser by the first version.
    const old = `${tag} old`, pid = crypto.randomUUID()
    await page.evaluate(([t, pid, png]) => localStorage.setItem('ariba_atelier_store', JSON.stringify({ state: {
      projects: [{ id: pid, code: '#CR-1', title: `${t} project`, targetDate: '2027-02-03', stageNum: 14, palette: [{ name: 'Red', hex: '#aa0000' }, { name: 'bad', hex: 'x' }], description: 'd', createdAt: '2026-01-01T00:00:00Z' }],
      sketches: [{ id: crypto.randomUUID(), projectId: pid, title: `${t} sketch`, garmentType: 'Coat', fabricName: 'Linen', imageUrl: `data:image/png;base64,${png}`, savedAt: 'nonsense' }, { id: crypto.randomUUID(), title: `${t} broken`, imageUrl: 'data:image/png;base64,AAAA' }],
      patterns: [{ id: `pat-${t}`, title: `${t} pattern`, patternNo: 'PT-7', image: '' }],
      notes: [{ id: crypto.randomUUID(), collectionId: pid, title: `${t} note`, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Rich words' }] }] } }, { id: crypto.randomUUID(), title: `${t} plain`, content: 'Plain words' }],
      deadlines: [{ id: crypto.randomUUID(), title: `${t} deadline`, daysLeft: 5, date: 'Upcoming' }], moodboards: [{ id: crypto.randomUUID(), title: `${t} board`, imageUrl: '' }], fittingLogs: [{ id: crypto.randomUUID(), projectId: pid, title: `${t} fitting`, date: '2026-03-04', notes: 'Too tight' }],
    }, version: 0 })), [old, pid, PNG.toString('base64')])
    await go('/settings')
    await page.getByRole('button', { name: 'Bring in 9 items' }).click()
    await page.getByRole('heading', { name: 'Brought in 8 items' }).waitFor({ timeout: 15000 })
    await page.getByText(`Could not bring in: ${old} broken`, { exact: false }).waitFor()
    await page.reload(); await page.getByRole('button', { name: 'Bring in 1 item', exact: true }).waitFor()
    assert.ok(await page.evaluate(() => localStorage.getItem('ariba_atelier_store')), 'the old copy stays')
    await page.getByRole('button', { name: 'Don’t show this again' }).click(); await page.getByRole('region', { name: 'Older work' }).waitFor({ state: 'detached' })

    // Backup, delete for good, restore only this test's things.
    await go('/settings?section=backup')
    const dl = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download backup' }).click()
    const file = JSON.parse(await readFile(await (await dl).path(), 'utf8'))
    const mine = (rows) => rows.filter((r) => String(r.title ?? r.name ?? '').startsWith(old))
    file.tables = Object.fromEntries(Object.entries(file.tables).map(([k, v]) => [k, mine(v)]))
    assert.equal(file.tables.projects[0].stage_num, 9); assert.equal(file.tables.projects[0].palette.length, 1); assert.equal(file.tables.projects[0].due_on, '2027-02-03')
    assert.equal(file.tables.notes.find((n) => n.title.endsWith('note')).body, 'Rich words'); assert.equal(file.tables.notes.filter((n) => n.project_id === pid).length, 2)
    const picture = file.tables.sketches[0].image_path
    assert.ok(file.files.some((f) => f.path === picture), 'pictures are in the backup')

    // Trash. Only this test's items are shown to this page, so emptying it can't touch anyone else's.
    await page.route(/deleted_at=not\.is\.null/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: mine(await res.json()) }) })
    await go('/settings?section=trash')
    const api = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token')); return JSON.parse(localStorage.getItem(k)).access_token })
    const base = new URL(fileUrl).origin, headers = { authorization: `Bearer ${api}`, apikey: 'local', 'content-type': 'application/json', prefer: 'return=representation' }
    for (const [t, rows] of Object.entries(file.tables)) for (const r of rows) if (t !== 'time_entries' && t !== 'profiles') await fetch(`${base}/rest/v1/${t}?id=eq.${r.id}`, { method: 'PATCH', headers, body: JSON.stringify({ deleted_at: new Date().toISOString() }) })
    await page.reload(); await page.getByRole('button', { name: `Restore ${old} plain` }).click(); await toast(`Restored “${old} plain”`)
    await page.getByLabel('Search the trash').fill('zzz'); await page.getByText('Nothing in the trash matches.', { exact: false }).waitFor(); await page.getByLabel('Search the trash').fill('')
    await page.getByRole('button', { name: `Delete ${old} pattern forever` }).click(); await page.getByRole('button', { name: 'Delete forever', exact: true }).last().click(); await toast('Deleted forever')
    await page.getByRole('button', { name: 'Empty trash' }).click(); await page.getByRole('heading', { name: 'Delete 6 things forever?' }).waitFor()
    await page.getByRole('button', { name: 'Delete 6 things' }).click(); await page.getByRole('heading', { name: 'The trash is empty' }).waitFor()
    await toast('Trash emptied') // the files go last, so leaving any sooner would keep some

    await go('/settings?section=backup')
    await page.getByLabel('Backup file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') }); await page.getByText('That file is not a backup of a studio.').waitFor()
    await page.getByLabel('Backup file').setInputFiles({ name: 'mine.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
    await page.getByRole('button', { name: 'Add 7 items' }).click()
    await page.getByText('Added 7 items and put back 1 file.').waitFor({ timeout: 20000 }).catch(async () => assert.fail(`Restore said: ${(await page.locator('main').innerText()).slice(-400)}`)); await page.getByText('Skipped 1 item already here.').waitFor()
    const signed = await (await fetch(`${base}/storage/v1/object/sign/studio`, { method: 'POST', headers, body: JSON.stringify({ paths: [picture, picture.replace(/\.\w+$/, '.thumb.webp')] }) })).json()
    assert.ok(signed.every((x) => x.signedURL), 'picture and thumbnail are back')

    for (const [t, rows] of Object.entries(file.tables)) for (const r of rows) await fetch(`${base}/rest/v1/${t}?id=eq.${r.id}`, { method: 'DELETE', headers })

    // Profile, preferences and password checks.
    await go('/settings'); await page.getByLabel('Programme').waitFor(); const programme = await page.getByLabel('Programme').inputValue(); await page.getByLabel('Programme').fill(`BA ${tag}`); await page.getByRole('button', { name: 'Save profile' }).click(); await toast('Profile saved')
    await page.reload(); await page.getByLabel('Programme').waitFor(); assert.equal(await page.getByLabel('Programme').inputValue(), `BA ${tag}`)
    await page.getByLabel('Programme').fill(programme); await page.getByRole('button', { name: 'Save profile' }).click(); await toast('Profile saved')
    await go('/settings?section=account'); await page.getByLabel('New password', { exact: true }).fill('short'); await page.getByRole('button', { name: 'Change password' }).click(); await page.getByText('Use at least 10 characters.', { exact: true }).waitFor()
    await page.getByLabel('New password', { exact: true }).fill('long enough words'); await page.getByLabel('New password again').fill('something else'); await page.getByText('The two passwords don’t match.').waitFor()
    assert.deepEqual(await overflow(), [])
    assert.deepEqual([...problems, ...visitor.problems], [])
  } finally { await visitor?.close(); await s.close(); stop() }
}

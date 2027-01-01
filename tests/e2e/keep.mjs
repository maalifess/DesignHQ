// Settings: old browser work, backup and restore, the trash, profile and password.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ownStudio } from './kit.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64')
export default async function (open) {
  const tag = `keep${Date.now().toString(36)}`
  // It empties the trash, so it can't share a studio with the other tests.
  const { app, backend: base, stop } = await ownStudio(5191, { empty: false })
  const s = await open({ app }).catch((e) => { stop(); throw e })
  const { page, go, problems, overflow } = s
  const toast = (t) => page.getByText(t, { exact: true }).first().waitFor()
  try {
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
    const headers = { authorization: `Bearer ${api}`, apikey: 'local', 'content-type': 'application/json', prefer: 'return=representation' }
    for (const [t, rows] of Object.entries(file.tables)) for (const r of rows) if (t !== 'time_entries' && t !== 'profiles') await fetch(`${base}/rest/v1/${t}?id=eq.${r.id}`, { method: 'PATCH', headers, body: JSON.stringify({ deleted_at: new Date().toISOString() }) })
    await page.reload(); await page.getByRole('button', { name: `Restore ${old} plain` }).click(); await toast(`Restored “${old} plain”`)
    await page.getByLabel('Search the trash').fill('zzz'); await page.getByText('Nothing in the trash matches.', { exact: false }).waitFor(); await page.getByLabel('Search the trash').fill('')
    await page.getByRole('button', { name: `Delete ${old} pattern forever` }).click(); await page.getByRole('button', { name: 'Delete forever', exact: true }).last().click(); await toast('Deleted forever')
    await page.getByRole('button', { name: `Delete ${old} pattern forever` }).waitFor({ state: 'detached' }) // the count below is taken from this list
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
    assert.deepEqual(problems, [])
  } finally { await s.close(); stop() }
}

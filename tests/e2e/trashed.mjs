import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'
import { APP } from './kit.mjs'
// A collection in the trash takes its looks out of sight, and restoring it brings back every one of them.
export default async function (open) {
  const sb = createClient(`http://127.0.0.1:${Number(APP.split(':').pop()) + 49200}`, 'local', { auth: { persistSession: false, autoRefreshToken: false } })
  assert.ifError((await sb.auth.signInWithPassword(LOCAL_USER)).error)
  const tag = Date.now().toString(36), add = async (t, v) => { const { data, error } = await sb.from(t).insert(v).select().single(); assert.ifError(error); return data }
  const col = await add('projects', { title: `Ghost ${tag}` }), look = await add('looks', { project_id: col.id, name: `Cape ${tag}`, image_path: `looks/${crypto.randomUUID()}.png` })
  const note = await add('notes', { title: `Loose ${tag}`, body: '' }), sketch = await add('sketches', { title: `Cape study ${tag}`, project_id: col.id, look_id: look.id }), piece = await add('portfolio_pieces', { title: `Shown ${tag}`, project_id: col.id, visible: false })
  const s = await open()
  try {
    const { page } = s
    const box = page.getByRole('combobox', { name: 'Search the studio' }), hit = page.getByRole('option', { name: `Cape ${tag}` })
    const search = async () => { await page.getByRole('heading', { level: 1 }).first().waitFor(); await page.waitForLoadState('networkidle'); await page.keyboard.press('Control+k'); await box.fill(`cape ${tag} look`) }
    /** Everywhere else a look is offered by name: a note, a sketch's details, and a portfolio piece's pictures. */
    const offered = async () => {
      await s.go(`/notes/${note.id}`); await page.getByLabel('Note title').waitFor(); await page.waitForLoadState('networkidle')
      const inNote = await page.locator(`datalist option[value="Cape ${tag}"]`).count()
      await s.go(`/sketchbook/${sketch.id}`); await page.getByRole('button', { name: 'Details' }).or(page.getByRole('tab', { name: 'Details' })).first().click(); await page.getByLabel('Collection').waitFor(); await page.waitForLoadState('networkidle')
      const inSketch = await page.getByLabel('Look', { exact: true }).locator('option', { hasText: `Cape ${tag}` }).count()
      await s.go('/portfolio'); await page.getByRole('button', { name: `Edit Shown ${tag}` }).click(); await page.getByRole('heading', { name: 'Edit piece' }).waitFor(); await page.waitForLoadState('networkidle')
      const inPiece = await page.getByRole('region', { name: 'From the collection' }).getByText(`Cape ${tag}`).count()
      return [inNote, inSketch, inPiece]
    }
    await s.go('/'); await search(); await hit.waitFor()
    assert.deepEqual(await offered(), [1, 1, 1], 'a look is offered while its collection is here')

    await s.go('/collections'); await page.getByLabel('Search collections').fill(tag)
    await page.getByRole('button', { name: `Options for Ghost ${tag}`, exact: true }).click(); await page.getByRole('menuitem', { name: 'Move to trash' }).click()
    await page.getByText(`Moved "Ghost ${tag}" to the trash`).waitFor()
    await s.go('/'); await search(); await page.getByText('Nothing matches').waitFor()
    assert.deepEqual(await offered(), [0, 0, 0], 'and nowhere once the collection is in the trash')
    assert.deepEqual((await sb.from('looks').select('*').eq('id', look.id).single()).data, look, 'the look itself is left exactly as it was')

    await s.go('/settings?section=trash'); await page.getByRole('button', { name: `Restore Ghost ${tag}` }).click(); await page.getByText(`Restored “Ghost ${tag}”`).waitFor()
    await s.go('/'); await search(); await hit.click(); await page.waitForURL(`**/collections/${col.id}?tab=lineup`)
    await page.getByRole('button', { name: `Open look 1: Cape ${tag}` }).waitFor()
    assert.deepEqual(await offered(), [1, 1, 1], 'all back after a restore')
    assert.deepEqual(s.problems, [])
  } finally { await s.close(); for (const [t, r] of [['portfolio_pieces', piece], ['sketches', sketch], ['notes', note], ['projects', col]]) await sb.from(t).delete().eq('id', r.id) }
}

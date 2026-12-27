import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'
import { APP } from './kit.mjs'
// Saves that fail or arrive late must never replace newer work or delete something that was brought back.
export default async function (open) {
  const sb = createClient(`http://127.0.0.1:${APP.split(':').pop().replace('51', '543')}`, 'local', { auth: { persistSession: false, autoRefreshToken: false } })
  assert.ifError((await sb.auth.signInWithPassword(LOCAL_USER)).error)
  const tag = Date.now().toString(36), add = async (t, v) => { const { data, error } = await sb.from(t).insert(v).select().single(); assert.ifError(error); return data }
  const note = await add('notes', { title: `Slow ${tag}`, body: 'start' }), pattern = await add('patterns', { title: `Slow ${tag}`, pattern_no: `S-${tag}` }), binned = await add('notes', { title: `Binned ${tag}`, body: '', deleted_at: new Date().toISOString() })
  const s = await open()
  try {
    const { page } = s
    // The first save hangs and then fails; what is typed meanwhile must win.
    const failFirst = async (table) => { let n = 0; await page.route(`**/rest/v1/${table}*`, async (r) => { if (r.request().method() !== 'PATCH' || n++) return r.continue(); await new Promise((ok) => setTimeout(ok, 2000)); await r.abort() }) }
    const until = async (table, id, ok) => { let row; for (let i = 0; i < 60; i++) { row = (await sb.from(table).select('*').eq('id', id).single()).data; if (ok(row)) return row; await page.waitForTimeout(150) } assert.fail(`${table} ended as ${JSON.stringify(row).slice(0, 300)}`) }
    await failFirst('notes')
    await s.go(`/notes/${note.id}`)
    const text = page.locator('.ProseMirror'); await text.click(); await page.keyboard.press('Control+End')
    await page.keyboard.type(' one'); await page.waitForTimeout(1000); await page.keyboard.type(' two'); await page.waitForTimeout(3500)
    await page.locator('h1, h2').first().click({ force: true }).catch(() => {})
    await until('notes', note.id, (r) => r.body.includes('start one two'))
    await page.waitForTimeout(1200)
    await until('notes', note.id, (r) => r.body.includes('start one two'))

    await failFirst('patterns')
    await s.go(`/patterns/${pattern.id}`)
    const cloth = page.getByLabel('Main fabric')
    await cloth.fill('Calico'); await page.waitForTimeout(1000); await cloth.fill('Linen'); await page.waitForTimeout(3500)
    await s.go('/patterns'); await until('patterns', pattern.id, (r) => r.fabric === 'Linen')

    // Brought back on her phone while this trash list is open.
    await s.go('/settings?section=trash')
    const gone = page.getByRole('button', { name: `Delete Binned ${tag} forever` }); await gone.waitFor()
    await sb.from('notes').update({ deleted_at: null }).eq('id', binned.id)
    await gone.click(); await page.getByRole('button', { name: 'Delete forever', exact: true }).last().click()
    await page.getByText('no longer in the trash').waitFor()
    assert.equal((await sb.from('notes').select('id').eq('id', binned.id)).data.length, 1, 'a restored note is never deleted')
  } finally { await s.close(); await sb.from('notes').delete().in('id', [note.id, binned.id]); await sb.from('patterns').delete().eq('id', pattern.id) }
}

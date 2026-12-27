import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { LOCAL_USER } from '../../scripts/local/seed.mjs'
import { APP } from './kit.mjs'
// Pictures the first version kept inside the database move to file storage when she opens the app.
export default async function (open) {
  const sb = createClient(`http://127.0.0.1:${APP.split(':').pop().replace('51', '543')}`, 'local', { auth: { persistSession: false, autoRefreshToken: false } })
  assert.ifError((await sb.auth.signInWithPassword(LOCAL_USER)).error)
  const dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const title = `Old drawing ${Date.now()}`
  const { data: row, error } = await sb.from('sketches').insert({ title, image_url: dot }).select().single()
  assert.ifError(error)
  const s = await open()
  try {
    let now
    for (let i = 0; i < 40; i++) { now = (await sb.from('sketches').select('*').eq('id', row.id).single()).data; if (now.image_path) break; await s.page.waitForTimeout(150) }
    assert.match(now.image_path ?? '', /^sketches\/.+\.webp$/)
    assert.equal(now.image_url, null)
    await s.go('/sketchbook'); await s.page.getByText(title).first().waitFor()
    assert.deepEqual(s.problems, [])
  } finally { await s.close(); await sb.from('sketches').delete().eq('id', row.id) }
}

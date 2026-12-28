// Sample data for the local backend only. Never runs against the real studio.
import { deflateSync } from 'node:zlib'
import { createClient } from '@supabase/supabase-js'
import { LOCAL_SETUP_CODE } from './backend.mjs'

export const LOCAL_USER = { email: 'ariba@atelier.test', password: 'local-only-password' }

const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o }
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** A draped-cloth picture in two colours, as PNG. */
function cloth(a, b, seed = 1, w = 420, h = 560) {
  const [A, B] = [rgb(a), rgb(b)], raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fold = Math.sin((x + 40 * Math.sin(y / (90 + seed * 9))) / (16 + seed * 3)) * 0.5 + 0.5, k = Math.min(1, Math.max(0, fold * 0.8 + (y / h) * 0.2))
    for (let c = 0; c < 3; c++) raw[y * (w * 3 + 1) + 1 + x * 3 + c] = A[c] * (1 - k) + B[c] * k
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export async function seed(url) {
  const sb = createClient(url, 'local', { auth: { persistSession: false, autoRefreshToken: false } })
  const must = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data }
  const { user } = await must(sb.auth.signUp(LOCAL_USER))
  await must(sb.rpc('claim_studio', { setup_code: LOCAL_SETUP_CODE, owner_name: 'Ariba' }))
  await must(sb.from('profiles').update({ university: 'School of Fashion Design', program: 'BA Fashion Design, year 3', onboarded_at: new Date(Date.now() - 60 * 86_400_000).toISOString() }).eq('id', user.id))
  const pic = async (folder, a, b, s) => {
    const path = `${folder}/${crypto.randomUUID()}.png`, blob = new Blob([cloth(a, b, s)], { type: 'image/png' })
    await must(sb.storage.from('studio').upload(path, blob)); await must(sb.storage.from('studio').upload(path.replace('.png', '.thumb.webp'), blob)); return path
  }
  // One request per row, so columns left out keep their defaults.
  const add = async (t, rows) => { const out = []; for (const r of [rows].flat()) out.push(await must(sb.from(t).insert(r).select().single())); return out }
  const pal = (...c) => c.map(([name, hex]) => ({ name, hex }))
  const [monsoon, tailoring, zero, bridal] = await Promise.all([
    { title: 'Monsoon Wedding Guest', category: 'Final Term', season: 'Fashion Design 301', description: 'Six rain-ready occasion looks in lawn and organza, built around a detachable cape.', stage_num: 6, due_on: day(9), budget: 45000, palette: pal(['Wet clay', '#8c3f2f'], ['Storm', '#33475b'], ['Marigold', '#eba52c'], ['Mist', '#cfd8dc']), cover: ['#33475b', '#eba52c'] },
    { title: 'Soft Tailoring', category: 'Mid Term', season: 'Pattern Cutting 302', description: 'An unstructured blazer and pleated trouser with no shoulder pads.', stage_num: 5, due_on: day(2), budget: 18000, palette: pal(['Ink', '#1f2633'], ['Oat', '#d9c8a9'], ['Rose dust', '#c98b94']), cover: ['#1f2633', '#c98b94'] },
    { title: 'Zero Waste Kurta', category: 'Assignment', season: 'Sustainable Practice', description: 'One metre-wide length, no offcuts.', stage_num: 3, due_on: day(21), budget: null, palette: pal(['Leaf', '#3f7a53'], ['Lime wash', '#dfe8c8']), cover: null },
    { title: 'Velvet Study', category: 'Personal', season: null, description: '', stage_num: 9, due_on: day(-30), budget: 12000, palette: pal(['Merlot', '#5c0016'], ['Blush', '#e7b8c0'], ['Gold', '#c79a3b']), cover: ['#5c0016', '#e7b8c0'] },
  ].map(async ({ cover, ...p }, i) => (await add('projects', { ...p, code: `C-${101 + i}`, cover_path: cover && (await pic('covers', ...cover, i + 1)) }))[0]))
  const looks = await add('looks', await Promise.all([
    ['Cape and column dress', 'Dress', 'sewing', '#33475b', '#cfd8dc'], ['Pleated lawn kurta', 'Kameez', 'toile', '#eba52c', '#8c3f2f'], ['Organza overcoat', 'Coat', 'design', '#cfd8dc', '#33475b'], ['Draped sari gown', 'Gown', 'finished', '#8c3f2f', '#eba52c'],
  ].map(async ([name, garment_type, status, a, b], i) => ({ project_id: monsoon.id, name, garment_type, status, fabric: 'Cotton lawn, silk organza', construction: 'French seams throughout. Rolled hem.', position: i + 1, image_path: await pic('looks', a, b, i + 2), measurements: [{ name: 'Centre back length', value: '112 cm' }, { name: 'Hem width', value: '180 cm' }] }))))
  await add('sketches', await Promise.all([['Cape study', monsoon.id, looks[0].id, '#cfd8dc', '#33475b'], ['Blazer front', tailoring.id, null, '#d9c8a9', '#1f2633'], ['Collar ideas', null, null, '#f5dfe5', '#7a0c26'], ['Kurta flat', zero.id, null, '#dfe8c8', '#3f7a53'], ['Pleat test', monsoon.id, null, '#eba52c', '#f7ead0']].map(async ([title, project_id, look_id, a, b], i) => ({ title, project_id, look_id, garment_type: ['Dress', 'Jacket', 'Other', 'Kameez', 'Skirt'][i], favourite: i === 0, image_path: await pic('sketches', a, b, i + 1) }))))
  await add('patterns', [
    { title: 'Basic bodice block', pattern_no: 'P-001', category: 'Top', stage: 'final', fabric: 'Calico', notions: 'None', seam_allowance_mm: 10, pieces_list: [{ name: 'Front', cut: 1, onFold: true, fabric: 'Main', notes: '' }, { name: 'Back', cut: 2, onFold: false, fabric: 'Main', notes: 'Mirror' }], size_chart: { unit: 'cm', sizes: ['8', '10', '12', '14'], base: '10', rows: [{ name: 'Bust', base: 88, step: 4 }, { name: 'Waist', base: 70, step: 4 }] } },
    { title: 'Soft blazer', pattern_no: 'P-002', category: 'Jacket', stage: 'toile', project_id: tailoring.id, fabric: 'Wool blend', image_path: await pic('patterns', '#d9c8a9', '#1f2633', 3) }, { title: 'Cape, detachable', pattern_no: 'P-003', category: 'Other', stage: 'draft', project_id: monsoon.id }])
  await add('notes', [
    { title: 'Toile fitting 1', category: 'Fitting Notes', project_id: monsoon.id, body: 'Drop the armhole 1 cm.\nTake 2 cm out of the side seam.', pinned: true, look_ref: 'Cape and column dress' }, { title: 'Tutor feedback', category: 'Class', project_id: tailoring.id, body: 'Push the lapel wider.' }, { title: 'Fabric shop hours', category: 'General', body: 'Closed on Sundays.' }])
  await add('tasks', [['Cut the cape lining', 'todo', 'high', 1, monsoon.id], ['Order organza', 'doing', 'normal', 0, monsoon.id], ['Press blazer toile', 'todo', 'normal', 2, tailoring.id], ['Photograph kurta', 'todo', 'low', null, zero.id], ['Buy pattern paper', 'done', 'normal', -2, null], ['Fix lapel notch', 'todo', 'high', -1, tailoring.id]].map(([title, status, priority, d, project_id], i) => ({ title, status, priority, project_id, due_on: d === null ? null : day(d), position: i + 1, completed_at: status === 'done' ? new Date().toISOString() : null })))
  await add('deadlines', [['Mid term submission', 2, 'deadline', '10:00', tailoring.id], ['Second fitting', 4, 'fitting', '15:30', monsoon.id], ['Final review', 9, 'deadline', null, monsoon.id], ['Draping class', 1, 'class', '09:00', null]].map(([title, d, kind, due_time, project_id]) => ({ title, due_on: day(d), kind, due_time, project_id })))
  const h = 3600000
  await add('time_entries', [[1, 2.5, monsoon.id], [2, 1.2, tailoring.id], [3, 3, monsoon.id], [5, 0.75, zero.id]].map(([d, n, project_id]) => { const s = Date.now() - d * 24 * h; return { project_id, note: 'Studio time', started_at: new Date(s).toISOString(), ended_at: new Date(s + n * h).toISOString() } }))
  const insp = await Promise.all([['Rain on glass', '#33475b', '#cfd8dc', ['rain', 'texture']], ['Marigold garland', '#eba52c', '#8c3f2f', ['colour']], ['Fern', '#3f7a53', '#dfe8c8', ['nature', 'texture']], ['Old theatre curtain', '#5c0016', '#c98b94', ['velvet']]].map(async ([title, a, b, tags], i) => ({ title, tags, image_path: await pic('inspiration', a, b, i + 1), palette: pal(['One', a], ['Two', b]), width: 420, height: 560 })))
  await add('inspiration', insp)
  const it = (o, i) => ({ id: crypto.randomUUID(), rotation: 0, z: i + 1, ...o })
  await add('moodboards', [{ title: 'Monsoon mood', project_id: monsoon.id, palette: monsoon.palette, items: [{ type: 'image', path: insp[0].image_path, x: 60, y: 60, w: 260, h: 346 }, { type: 'image', path: insp[1].image_path, x: 350, y: 90, w: 220, h: 293, rotation: -3 }, { type: 'colour', hex: '#eba52c', name: 'Marigold', x: 600, y: 80, w: 110, h: 130 }, { type: 'note', text: 'Wet pavement, bright cloth', x: 600, y: 240, w: 190, h: 120 }].map(it) }, { title: 'Empty board' }])
  await add('materials', [['Silk organza', 'fabric', 'ordered', 6, 'm', 1850, 'Cloth Market', monsoon.id], ['Cotton lawn', 'fabric', 'in_hand', 8, 'm', 650, 'Cloth Market', monsoon.id], ['Invisible zip 40 cm', 'notion', 'to_buy', 3, 'pcs', 120, 'Trim House', monsoon.id], ['Wool blend', 'fabric', 'in_hand', 3, 'm', 2400, 'Mill shop', tailoring.id], ['Pattern paper', 'tool', 'to_buy', 1, 'roll', 900, '', null]].map(([name, kind, status, quantity, unit, unit_cost, supplier, project_id]) => ({ name, kind, status, quantity, unit, unit_cost, supplier, project_id })))
  await add('fit_profiles', [{ name: 'Studio dress form', kind: 'dress_form', measurements: { bust: 88, waist: 69, hip: 95, nape_waist: 40.5 } }, { name: 'Sana', kind: 'model', measurements: { bust: 84, waist: 65, hip: 92, height: 174 }, notes: 'Left shoulder slightly lower.' }])
  return sb
}

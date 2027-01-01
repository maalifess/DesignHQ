// What the three PDFs print: plain English as type, symbols, emoji and accented names as pictures, other scripts left out.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'

/** Everything the PDF writes as type, one line per piece, and how many pictures it holds. */
function read(bytes) {
  const raw = bytes.toString('latin1'), type = []
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let s = m[1]
    try { s = inflateSync(Buffer.from(s, 'latin1')).toString('latin1') } catch { /* this stream isn't packed */ }
    for (const t of s.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) type.push(t[1].replace(/\\(.)/g, '$1'))
  }
  return { type: type.join('\n'), pictures: (raw.match(/\/Subtype \/Image/g) ?? []).length }
}

/** Runs in the page: fills a small collection with the given words and makes one PDF of it. */
async function make({ kind, words }) {
  const base = { created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', deleted_at: null, project_id: 'p', image_path: null }
  const pattern = { ...base, id: 't', pattern_no: 'P-001', title: words.title, category: 'Outerwear', description: words.text, measurements: words.text, fabric: words.name, notions: '', stage: 'toile', seam_allowance_mm: 15, pieces_list: [{ name: words.name, cut: 2, onFold: true, fabric: words.name, notes: words.text }], size_chart: { unit: 'in', sizes: ['8', '10'], base: '8', rows: [{ name: words.name, base: 36.125, step: 1.5 }] } }
  if (kind === 'sheet') return (await import('/src/pages/pattern/sheet.ts')).savePatternSheet(pattern, words.title)
  const project = { ...base, id: 'p', title: words.title, category: 'Womenswear', season: words.name, description: words.text, stage_num: 3, palette: [{ hex: '#7a0c26', name: words.name }], due_on: '2027-05-01', cover_path: null }
  const look = { ...base, id: 'l', name: words.title, garment_type: 'Coat', description: words.text, fabric: words.name, construction: words.text.repeat(12), status: 'sewing', measurements: [{ name: words.name, value: words.size }], position: 1 }
  const material = { ...base, id: 'm', name: words.name, kind: 'fabric', status: 'in_hand', quantity: 3, unit: 'm', unit_cost: 1500, supplier: '', colour: words.name }
  return (await (await import('/src/pages/collection/pdf.ts'))[kind]({ project, looks: [look], patterns: [pattern], materials: [material], currency: 'PKR' }, () => {})).dropped
}

const PLAIN = { title: 'Graduate Collection', name: 'Wool crêpe', size: '74½ cm', text: 'Cut two fronts on the fold, then ease the sleeve head into the armhole. ' }
const SYMBOLS = { title: '🌸 Bloom', name: 'Dvořák ✓', size: '25⅛ in', text: '▶ Cut “two” at 1⅜ in → press ✓ then ease the sleeve head into the armhole 👩‍🎨. ' }
const URDU = { ...PLAIN, name: 'Kameez قمیض wool' }
export default async function run(open, saveTo) {
  const { page, problems, close } = await open()
  try {
    for (const kind of ['techPack', 'lookbook', 'sheet']) for (const [set, words] of Object.entries({ PLAIN, SYMBOLS, URDU })) {
      const [file, lost] = await Promise.all([page.waitForEvent('download'), page.evaluate(make, { kind, words })]), at = `${kind} ${set}`
      if (saveTo) await file.saveAs(`${saveTo}/${kind}-${set}.pdf`)
      const { type, pictures } = read(await readFile(await file.path()))
      assert.equal(Boolean(lost), set === 'URDU', `${at}: letters left out`)
      if (set !== 'SYMBOLS') { assert.equal(pictures, 0, `${at}: pictures`); assert.match(type, /Cut two fronts on the fold/, at); continue }
      // A word drawn once is used again, so a long pack holds only a few pictures.
      assert.ok(pictures > 2 && pictures < 60, `${at}: ${pictures} pictures`)
      assert.match(type.replace(/\s+/g, ' '), /Cut "two" at 1 3\/8 in -> press/, at); assert.match(type, /Bloom/, at)
      if (kind === 'techPack') assert.match(type, /^25 1\/8 in$/m, at)
      assert.ok(!type.includes('?'), `${at}: something was replaced`)
    }
    assert.deepEqual(problems, [])
  } finally { await close() }
}

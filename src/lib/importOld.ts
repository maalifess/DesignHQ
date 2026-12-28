// The first version of this app kept work in the browser, and some of it may never have been saved anywhere else.
// This finds what is missing and brings it in. The old copy in the browser is never changed or removed.
import { copyId, existingIds, dataUrlToBlob, idFor, insertRows, type BackupTable, type Progress } from './backup'
import { addDays, today } from './format'
import { isHex, loadBitmap, removeFiles, uploadImage } from './images'

const KEY = 'ariba_atelier_store'
const SEEN = 'atelier-old-work-done' // ids already brought in, so something she later deletes for good isn't offered again
type Old = Record<string, unknown>
export interface OldItem { id: string; table: Extract<BackupTable, 'projects' | 'sketches' | 'patterns' | 'notes' | 'deadlines' | 'moodboards'>; kind: string; title: string; row: Record<string, unknown>; image: string; guessed?: boolean }
export interface OldReport { added: number; failed: string[]; guessedDates: number }

const text = (v: unknown, max = 100_000): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Ids are kept. Very old ones that aren't in today's format always turn into the same new id. */
async function toId(old: unknown, fallback: Old): Promise<string> {
  const s = text(old) || JSON.stringify(fallback)
  if (UUID.test(s)) return s.toLowerCase()
  return idFor(s)
}
const day = (v: unknown): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(v))
  if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? m[0] : null }
  const t = /\d{4}/.test(text(v)) ? new Date(text(v)) : null
  return t && !isNaN(t.getTime()) ? `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` : null
}
const stamp = (v: unknown) => { const t = Date.parse(text(v)); return isNaN(t) ? new Date().toISOString() : new Date(t).toISOString() }
const nodeText = (n: unknown): string => {
  const { text: t, content, type } = (n ?? {}) as { text?: unknown; content?: unknown; type?: unknown }
  if (typeof t === 'string') return t
  if (type === 'hardBreak') return '\n'
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(nodeText).join(type === 'paragraph' || type === 'heading' ? '' : '\n')
}
/** Note content was plain text, or an editor document, or that document written out as text. */
function noteBody(content: unknown): { body: string; doc: Old | null } {
  let c = content
  if (typeof c === 'string' && /^\s*\{/.test(c)) try { c = JSON.parse(c) } catch { /* plain text that starts with a brace */ }
  if (c && typeof c === 'object') return { body: nodeText(c).trim(), doc: (c as Old).type === 'doc' && Array.isArray((c as Old).content) ? (c as Old) : null }
  return { body: typeof content === 'string' ? content : text(content), doc: null }
}
const picture = (v: unknown) => { const s = text(v, Infinity); return /^(data:image\/|https?:\/\/)/i.test(s) ? s : '' }
const stage = (v: unknown) => Math.min(9, Math.max(1, Math.round(Number(v)) || 1))
const join = (...lines: (string | false)[]) => lines.filter(Boolean).join('\n')

async function convert(state: Old): Promise<OldItem[]> {
  const out: OldItem[] = []
  const each = async (key: string, fn: (o: Old, id: string, projectId: string | null) => Omit<OldItem, 'id' | 'image' | 'title'> & { image?: string }) => {
    for (const o of Array.isArray(state[key]) ? (state[key] as unknown[]) : []) {
      if (!o || typeof o !== 'object') continue
      const old = o as Old, id = await toId(old.id, old), link = text(old.projectId ?? old.project_id) || text(old.collectionId ?? old.collection_id)
      const item = fn(old, id, link ? await toId(link, {}) : null)
      out.push({ image: '', ...item, id, title: String(item.row.title), row: { id, ...item.row } })
    }
  }
  await each('projects', (o) => ({ table: 'projects', kind: 'Collection', row: {
    code: text(o.code) || null, title: text(o.title) || 'Untitled collection', category: text(o.category) || 'Project', season: text(o.season) || null, description: text(o.description),
    stage_num: stage(o.stageNum ?? o.stage_num), due_on: day(o.targetDate ?? o.target_date), created_at: stamp(o.createdAt ?? o.created_at),
    palette: (Array.isArray(o.palette) ? (o.palette as Old[]) : []).filter((c) => isHex(text(c?.hex))).map((c) => ({ name: text(c.name) || 'Colour', hex: text(c.hex) })),
  } }))
  await each('sketches', (o, _id, project_id) => {
    const fabric = text(o.fabricName ?? o.fabric_name)
    return { table: 'sketches', kind: 'Sketch', image: picture(o.imageUrl ?? o.image_url), row: {
      project_id, title: text(o.title) || 'Untitled sketch', garment_type: text(o.garmentType ?? o.garment_type) || null,
      notes: join(fabric !== 'Silk Velvet' && fabric && `Fabric: ${fabric}`, !project_id && text(o.collectionTitle) && `Collection: ${text(o.collectionTitle)}`), // "Silk Velvet" was only the old default
      created_at: stamp(o.savedAt ?? o.created_at),
    } }
  })
  await each('patterns', (o, _id, project_id) => ({ table: 'patterns', kind: 'Pattern', image: picture(o.image), row: {
    project_id, pattern_no: text(o.patternNo ?? o.pattern_no) || null, title: text(o.title) || 'Untitled pattern', category: text(o.category) || null, description: text(o.description),
    measurements: text(o.measurements) || null, fabric: text(o.fabric) || null, notions: text(o.notions) || null, created_at: stamp(o.createdAt),
  } }))
  await each('notes', (o, _id, project_id) => ({ table: 'notes', kind: 'Note', row: {
    project_id, title: text(o.title) || 'Untitled note', category: text(o.category) || 'General', look_ref: text(o.lookRef ?? o.look_ref) || null, ...noteBody(o.content), created_at: stamp(o.createdAt ?? o.created_at ?? o.date),
  } }))
  await each('fittingLogs', (o, _id, project_id) => ({ table: 'notes', kind: 'Fitting log', row: {
    project_id, title: text(o.title) || 'Fitting', category: 'Fitting Notes', look_ref: null, doc: null, body: join(text(o.date) && `Date: ${text(o.date)}`, noteBody(o.notes).body), created_at: stamp(o.date),
  } }))
  await each('deadlines', (o, _id, project_id) => {
    const left = Math.round(Number(o.daysLeft ?? o.days_left))
    return { table: 'deadlines', kind: 'Deadline', guessed: !day(o.date), row: { project_id, title: text(o.title) || 'Deadline', detail: text(o.detail), kind: 'deadline', due_on: day(o.date) ?? addDays(today(), Number.isFinite(left) ? Math.max(-3650, Math.min(3650, left)) : 0) } }
  })
  await each('moodboards', (o, _id, project_id) => ({ table: 'moodboards', kind: 'Mood board', image: picture(o.imageUrl), row: { project_id, title: text(o.title) || 'Untitled board' } }))
  return [...new Map(out.map((i) => [`${i.table}:${i.id}`, i])).values()]
}
const seen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
/** Stops offering these. Also used for "Don't show this again". */
export const markSeen = (ids: string[]) => { try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seen(), ...ids])])) } catch { /* the offer simply stays */ } }

/** Work in this browser that isn't in the studio or its trash. */
export async function findOldWork(): Promise<OldItem[]> {
  let state: unknown
  try { const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); state = raw?.state ?? raw } catch { return [] }
  if (!state || typeof state !== 'object') return []
  const skip = new Set(seen()), items = (await convert(state as Old)).filter((i) => !skip.has(i.id)), missing: OldItem[] = []
  const here: string[] = []
  for (const table of new Set(items.map((i) => i.table))) {
    const have = await existingIds(table)
    for (const i of items.filter((x) => x.table === table)) if (have.has(i.id) || have.has(await copyId(i.id))) here.push(i.id); else missing.push(i)
  }
  // Once it is in somebody's studio, it isn't offered to the next person who signs in on this computer.
  if (here.length) markSeen(here)
  return missing
}
export async function importOldWork(items: OldItem[], progress: Progress): Promise<OldReport> {
  const report: OldReport = { added: 0, failed: [], guessedDates: 0 }
  const projects = await existingIds('projects')
  let done = 0
  for (const item of [...items].sort((a, b) => Number(b.table === 'projects') - Number(a.table === 'projects'))) {
    const row = { ...item.row }
    if (row.project_id && !projects.has(String(row.project_id))) { const copy = await copyId(String(row.project_id)); row.project_id = projects.has(copy) ? copy : null }
    let path: string | null = item.image || null, uploaded: string | null = null
    if (item.image.startsWith('data:')) {
      let up = null
      try { up = await uploadImage(dataUrlToBlob(item.image), item.table) } catch { /* damaged picture */ }
      // Without its picture the item would count as saved and the picture would be lost, so leave it for another try.
      if (!up) { report.failed.push(item.title); progress(++done, items.length); continue }
      path = uploaded = up.path
    }
    if (path && item.table !== 'moodboards') row.image_path = path
    if (path && item.table === 'moodboards') {
      const img = await loadBitmap(item.image).catch(() => null), w = 320
      row.items = [{ id: crypto.randomUUID(), type: 'image', path, x: 60, y: 60, w, h: img ? Math.round((w * img.naturalHeight) / img.naturalWidth) : 420, rotation: 0, z: 1 }]
    }
    let [id] = await insertRows(item.table, [row])
    // The same item may already be in another account's studio, which has the use of its id.
    if (!id) [id] = await insertRows(item.table, [{ ...row, id: await copyId(item.id) }])
    if (id) {
      report.added++; markSeen([item.id])
      if (item.table === 'projects') projects.add(id)
      if (item.guessed) report.guessedDates++
    } else { report.failed.push(item.title); void removeFiles([uploaded]) }
    progress(++done, items.length)
  }
  return report
}

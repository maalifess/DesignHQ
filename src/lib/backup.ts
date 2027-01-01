// Everything in one file: download it, add missing things back from it, and tidy up files after permanent deletes.
import { destroyRow, queryClient, refresh, TRASHABLE, type TrashItem } from './db'
import { loadBitmap, removeFiles, thumbPath } from './images'
import { mostlyEmpty, profilePatch, readProfile, type SavedProfile } from './profileBackup'
import { explain, supabase } from './supabase'
import { toast } from './toast'
import type { PortfolioImage, Profile, TableName } from './types'

type Raw = Record<string, unknown> & { id: string }
export type Progress = (done: number, total: number) => void
type Bucket = 'studio' | 'portfolio'

/** Parents come before the things that point at them. Only these columns are ever written back. */
const COMMON = ['id', 'created_at', 'updated_at']
const COLUMNS = {
  projects: ['code', 'title', 'category', 'season', 'description', 'stage_num', 'palette', 'due_on', 'cover_path', 'budget', 'archived_at', 'deleted_at'],
  looks: ['project_id', 'name', 'garment_type', 'description', 'fabric', 'construction', 'status', 'image_path', 'measurements', 'position', 'deleted_at'],
  sketches: ['project_id', 'look_id', 'title', 'garment_type', 'image_path', 'document', 'notes', 'favourite', 'deleted_at'],
  patterns: ['project_id', 'pattern_no', 'title', 'category', 'description', 'measurements', 'fabric', 'notions', 'image_path', 'file_path', 'file_name', 'stage', 'seam_allowance_mm', 'pieces_list', 'size_chart', 'deleted_at'],
  notes: ['project_id', 'title', 'category', 'look_ref', 'body', 'doc', 'pinned', 'deleted_at'],
  deadlines: ['project_id', 'title', 'detail', 'due_on', 'due_time', 'kind', 'done', 'deleted_at'],
  tasks: ['project_id', 'title', 'notes', 'status', 'priority', 'due_on', 'position', 'completed_at', 'deleted_at'],
  time_entries: ['project_id', 'note', 'started_at', 'ended_at'],
  moodboards: ['project_id', 'title', 'description', 'background', 'items', 'palette', 'deleted_at'],
  inspiration: ['project_id', 'title', 'image_path', 'source_url', 'tags', 'palette', 'width', 'height', 'deleted_at'],
  materials: ['project_id', 'name', 'kind', 'status', 'quantity', 'unit', 'unit_cost', 'supplier', 'url', 'colour', 'image_path', 'notes', 'deleted_at'],
  fit_profiles: ['name', 'kind', 'measurements', 'notes', 'image_path', 'deleted_at'],
  portfolio_pieces: ['project_id', 'title', 'description', 'year', 'credits', 'images', 'position', 'visible', 'deleted_at'],
} satisfies Partial<Record<TableName, string[]>>
export type BackupTable = keyof typeof COLUMNS
const TABLES = Object.keys(COLUMNS) as BackupTable[]

export const TABLE_NAMES: Record<BackupTable, [one: string, many: string]> = {
  projects: ['collection', 'collections'], looks: ['look', 'looks'], sketches: ['sketch', 'sketches'], patterns: ['pattern', 'patterns'],
  notes: ['note', 'notes'], deadlines: ['calendar date', 'calendar dates'], tasks: ['task', 'tasks'], time_entries: ['time entry', 'time entries'],
  moodboards: ['mood board', 'mood boards'], inspiration: ['inspiration picture', 'inspiration pictures'], materials: ['material', 'materials'],
  fit_profiles: ['fit profile', 'fit profiles'], portfolio_pieces: ['portfolio piece', 'portfolio pieces'],
}

// ── Reading ─────────────────────────────────────────────────────────────────
async function loadAll(table: TableName, columns = '*'): Promise<Raw[]> {
  const page = table === 'sketches' && columns === '*' ? 20 : 500 // drawings can be large
  const out: Raw[] = []
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from(table).select(columns).order('id').range(from, from + page - 1)
    if (error) throw new Error(explain(error))
    out.push(...(data as unknown as Raw[]))
    if (data.length < page) return out
  }
}
const signedInAs = async () => (await supabase.auth.getSession()).data.session?.user.id ?? ''
/** Always the same new id for the same words. */
export async function idFor(words: string): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(words)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
/** What something from another account is called in this one. An id can only be used once, and the other account still has it. */
export const copyId = async (id: string) => idFor(`${await signedInAs()}:${id.toLowerCase()}`)
/** Ids already in the studio, including things in the trash. */
export const existingIds = async (table: BackupTable) => new Set((await loadAll(table, 'id')).map((r) => r.id))

// Stored files are always "folder/<uuid>.<ext>", so they can be found anywhere: covers, board items, drawings, notes.
const FILE = /^[\w-]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.\w{2,5}$/i
export function filePaths(value: unknown, into = new Set<string>()): Set<string> {
  if (typeof value === 'string') { if (FILE.test(value)) into.add(value) }
  else if (Array.isArray(value)) value.forEach((v) => filePaths(v, into))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => filePaths(v, into))
  return into
}
async function pool<T>(list: T[], size: number, job: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => { while (next < list.length) await job(list[next++]) }))
}

// ── Download ────────────────────────────────────────────────────────────────
const toDataUrl = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error('A picture could not be read.')); r.readAsDataURL(blob) })
const MAX_PICTURES = 350_000_000 // past this, browsers cannot open the file again as text

export interface BackupResult { blob: Blob; rows: number; pictures: number; missing: number }
export async function makeBackup(withPictures: boolean, progress: Progress): Promise<BackupResult> {
  const tables: Record<string, Raw[]> = {}
  for (const t of ['profiles', ...TABLES] as const) tables[t] = await loadAll(t)
  const rows = TABLES.reduce((n, t) => n + tables[t].length, 0)
  const parts: string[] = [JSON.stringify({ app: 'ariba-atelier', version: 1, exported_at: new Date().toISOString(), account: await signedInAs(), tables }).slice(0, -1)]
  let pictures = 0, missing = 0
  if (withPictures) {
    const { portfolio_pieces, ...rest } = tables
    const files = [...[...filePaths(rest)].map((path) => ({ bucket: 'studio' as Bucket, path })), ...[...filePaths(portfolio_pieces)].map((path) => ({ bucket: 'portfolio' as Bucket, path }))]
    let done = 0, size = 0
    const saved: string[] = []
    progress(0, files.length)
    await pool(files, 4, async ({ bucket, path }) => {
      const { data } = await supabase.storage.from(bucket).download(path)
      if (data) {
        const url = await toDataUrl(data)
        size += url.length
        if (size > MAX_PICTURES) throw new Error('There are too many pictures for one file. Download the backup without pictures instead.')
        saved.push(JSON.stringify({ bucket, path, data: url })); pictures++
      } else missing++
      progress(++done, files.length)
    })
    parts.push(',"files":[', saved.join(','), ']')
  }
  parts.push('}')
  return { blob: new Blob(parts, { type: 'application/json' }), rows, pictures, missing }
}

// ── Restore ─────────────────────────────────────────────────────────────────
interface BackupFile { bucket: Bucket; path: string; data: string }
/** `copy` means it was made in another account, so everything in it is added as a copy. */
export interface Backup { exported_at: string; tables: Record<BackupTable, Raw[]>; profile: SavedProfile | null; files: BackupFile[]; unreadable: number; copy: boolean }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** Throws an Error with a sentence to show when the file is not usable. */
export async function readBackup(file: File): Promise<Backup> {
  let raw: unknown
  try { raw = JSON.parse(await file.text()) } catch { throw new Error('That file could not be read. Choose a backup that was downloaded from this page.') }
  if (!isObject(raw) || raw.app !== 'ariba-atelier' || !isObject(raw.tables)) throw new Error('That file is not a backup of a studio.')
  if (raw.version !== 1) throw new Error('That backup was made by a newer version of the studio. Reload this page and try again.')
  let unreadable = 0
  let tables = {} as Record<BackupTable, Raw[]>
  for (const t of TABLES) {
    const list = raw.tables[t] ?? []
    if (!Array.isArray(list)) throw new Error(`That backup is damaged: its ${TABLE_NAMES[t][1]} can't be read.`)
    const good = new Map<string, Raw>()
    for (const r of list) {
      if (isObject(r) && typeof r.id === 'string' && UUID.test(r.id)) good.set(r.id.toLowerCase(), { ...r, id: r.id.toLowerCase() })
      else unreadable++
    }
    tables[t] = [...good.values()]
  }
  let files = (Array.isArray(raw.files) ? raw.files : []).filter((f): f is BackupFile => isObject(f) && (f.bucket === 'studio' || f.bucket === 'portfolio') && typeof f.path === 'string' && FILE.test(f.path) && typeof f.data === 'string' && /^data:(image\/(png|jpeg|webp|gif)|application\/pdf)[;,]/.test(f.data))
  const profiles: unknown[] = Array.isArray(raw.tables.profiles) ? raw.tables.profiles : []
  let profile = readProfile(profiles[0])
  // Without its file, the picture would only leave a gap.
  if (profile && !files.some((f) => f.bucket === 'studio' && f.path === profile!.avatar_path)) delete profile.avatar_path
  // Backups from before accounts were noted down still have the profile in them.
  const me = await signedInAs(), from = typeof raw.account === 'string' ? [raw.account] : profiles.map((p) => (isObject(p) ? p.id : null))
  const copy = from.length > 0 && !from.includes(me)
  if (copy) ({ tables, profile, files } = await asCopies(tables, profile, files))
  return { exported_at: typeof raw.exported_at === 'string' && !isNaN(Date.parse(raw.exported_at)) ? raw.exported_at : new Date().toISOString(), tables, profile, files, unreadable, copy }
}
/** Gives every item and file a new id, the same one each time, and keeps what points at what. Restoring twice still adds nothing twice. */
async function asCopies(tables: Record<BackupTable, Raw[]>, profile: SavedProfile | null, files: BackupFile[]) {
  const fileId = (path: string) => path.slice(path.indexOf('/') + 1, path.lastIndexOf('.')).toLowerCase()
  const old = new Set([...Object.values(tables).flat().map((r) => r.id), ...[...filePaths(tables), ...files.map((f) => f.path)].map(fileId)])
  const next = new Map(await Promise.all([...old].map(async (id) => [id, await copyId(id)] as const)))
  const swap = (text: string) => text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (id) => next.get(id.toLowerCase()) ?? id)
  return { tables: JSON.parse(swap(JSON.stringify(tables))) as typeof tables, profile: profile?.avatar_path ? { ...profile, avatar_path: swap(profile.avatar_path) } : profile, files: files.map((f) => ({ ...f, path: swap(f.path) })) }
}
export interface Plan { table: BackupTable; add: number; have: number }
export async function planRestore(b: Backup): Promise<Plan[]> {
  const out: Plan[] = []
  for (const table of TABLES) {
    if (!b.tables[table].length) continue
    const have = await existingIds(table)
    const add = b.tables[table].filter((r) => !have.has(r.id)).length
    out.push({ table, add, have: b.tables[table].length - add })
  }
  return out
}

async function myProfile(): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', await signedInAs()).maybeSingle()
  if (error) throw new Error(explain(error))
  return data
}
/** `suggest` is for a studio whose own profile is mostly empty. `live` means the page is published, so its words show there straight away. */
export interface ProfilePlan { patch: SavedProfile; suggest: boolean; live: boolean }
/** What the backup's profile would change here. Null when that is nothing. */
export async function planProfile(b: Backup): Promise<ProfilePlan | null> {
  const now = b.profile && await myProfile(), patch = now ? profilePatch(now, b.profile!) : {}
  return now && Object.keys(patch).length ? { patch, suggest: mostlyEmpty(now), live: now.portfolio_published } : null
}

/** Adds rows; never changes one that exists. Resolves to the ids that were saved. */
export async function insertRows(table: BackupTable, rows: Record<string, unknown>[], progress?: (n: number) => void): Promise<string[]> {
  const added: string[] = [], size = table === 'sketches' ? 5 : 50
  const insert = async (list: Record<string, unknown>[]) => {
    const { error } = await supabase.from(table).insert(list as never, { defaultToNull: false })
    if (error && !error.code) throw new Error(explain(error)) // no connection: stop instead of failing every row
    if (!error) added.push(...list.map((r) => r.id as string))
    return !error
  }
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size)
    // If one row is bad, the whole batch is refused, so try them one by one.
    if (!(await insert(part)) && part.length > 1) for (const r of part) await insert([r])
    progress?.(part.length)
  }
  if (rows.length) refresh(table)
  return added
}
export function dataUrlToBlob(url: string): Blob {
  const [head, body = ''] = [url.slice(0, url.indexOf(',')), url.slice(url.indexOf(',') + 1)]
  const type = head.slice(5).split(';')[0] || 'application/octet-stream'
  if (!/;base64$/i.test(head)) return new Blob([decodeURIComponent(body)], { type })
  const bin = atob(body), bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}
async function thumbnail(blob: Blob): Promise<Blob | null> {
  try {
    const img = await loadBitmap(blob), k = Math.min(1, 560 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.8))
  } catch { return null }
}

/** `profile` is null when it wasn't asked for, or nothing in it was needed. `takenSlug` is a portfolio address somebody else has now. */
export interface RestoreReport { added: Partial<Record<BackupTable, number>>; skipped: number; failed: number; pictures: number; picturesFailed: number; profile: 'back' | 'failed' | null; takenSlug: string | null }
export async function restoreBackup(b: Backup, withProfile: boolean, progress: Progress): Promise<RestoreReport> {
  const report: RestoreReport = { added: {}, skipped: 0, failed: 0, pictures: 0, picturesFailed: 0, profile: null, takenSlug: null }
  const total = TABLES.reduce((n, t) => n + b.tables[t].length, 0) + b.files.length
  let done = 0
  const step = (n: number) => progress((done += n), total)
  const known: Partial<Record<BackupTable, Set<string>>> = {}
  const wanted = new Set<string>()
  for (const table of TABLES) {
    const have = await existingIds(table)
    known[table] = have
    const fresh = b.tables[table].filter((r) => !have.has(r.id))
    report.skipped += b.tables[table].length - fresh.length
    step(b.tables[table].length - fresh.length)
    const ready: Record<string, unknown>[] = []
    for (const r of fresh) {
      const row = Object.fromEntries([...COMMON, ...COLUMNS[table]].filter((c) => r[c] !== undefined).map((c) => [c, r[c]]))
      if (row.project_id && !known.projects!.has(String(row.project_id))) {
        if (table === 'looks') { report.failed++; step(1); continue } // a look can't exist without its collection
        row.project_id = null
      }
      if (row.look_id && !known.looks!.has(String(row.look_id))) row.look_id = null
      // Only one timer can run, so one that was running stops at the moment the backup was made.
      if (table === 'time_entries' && !row.ended_at) row.ended_at = [String(row.started_at), b.exported_at].sort((x, y) => Date.parse(x) - Date.parse(y))[1]
      // Restoring must never put something back on her public page by itself.
      if (table === 'portfolio_pieces') row.visible = false
      ready.push(row)
    }
    const added = await insertRows(table, ready, step)
    added.forEach((id) => have.add(id))
    if (added.length) report.added[table] = added.length
    report.failed += ready.length - added.length
    // Pictures come back for everything that is now in the studio.
    b.tables[table].filter((r) => have.has(r.id)).forEach((r) => filePaths(r, wanted))
  }
  const bring = withProfile ? b.profile : null, before = bring && await myProfile(), avatar = before && profilePatch(before, bring).avatar_path
  filePaths(avatar, wanted)
  let noAvatar = !avatar
  for (const bucket of ['studio', 'portfolio'] as const) {
    const files = b.files.filter((f) => f.bucket === bucket), use = files.filter((f) => wanted.has(f.path))
    step(files.length - use.length)
    const missing = new Set<string>()
    for (let i = 0; i < use.length; i += 100) {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrls(use.slice(i, i + 100).map((f) => f.path), 60)
      if (error) throw new Error(explain(error))
      data?.forEach((d, n) => { if (!d.signedUrl) missing.add(use[i + n].path) })
    }
    await pool(use, 3, async (f) => {
      if (missing.has(f.path)) {
        const blob = dataUrlToBlob(f.data)
        const { error } = await supabase.storage.from(bucket).upload(f.path, blob, { contentType: blob.type, cacheControl: '31536000' })
        if (error) { report.picturesFailed++; noAvatar ||= f.path === avatar }
        else {
          report.pictures++
          const small = blob.type.startsWith('image/') && blob.type !== 'image/gif' ? await thumbnail(blob) : null
          if (small) await supabase.storage.from(bucket).upload(thumbPath(f.path), small, { contentType: 'image/webp', cacheControl: '31536000' })
        }
      }
      step(1)
    })
  }
  // Worked out only now, because the pictures can take minutes and nothing typed meanwhile may be replaced.
  const now = bring && await myProfile(), { portfolio_slug: slug, ...patch } = now ? profilePatch(now, bring) : {}
  if (noAvatar) delete patch.avatar_path
  const change = async (values: Partial<Profile>) => {
    const { error } = await supabase.from('profiles').update(values).eq('id', now!.id)
    if (error && !error.code) throw new Error(explain(error))
    return error
  }
  if (Object.keys(patch).length) report.profile = await change(patch) ? 'failed' : 'back'
  // By itself, because an address can only belong to one person, and the account this came from often still has it.
  if (slug) {
    const error = await change({ portfolio_slug: slug })
    if (error?.code === '23505') report.takenSlug = slug
    else if (error) report.profile = 'failed'
    else report.profile ??= 'back'
  }
  if (now) refresh('profiles')
  void queryClient.invalidateQueries({ queryKey: ['trash'] })
  return report
}

// ── Deleting for good ───────────────────────────────────────────────────────
/** Every file a trashed item owns. A collection takes its looks with it. */
async function ownedFiles({ table, row }: TrashItem): Promise<string[]> {
  const out = filePaths(row)
  if (table === 'projects') {
    const { data } = await supabase.from('looks').select('image_path').eq('project_id', row.id)
    filePaths(data, out)
  }
  if (table === 'sketches') {
    const { data } = await supabase.from('sketches').select('document').eq('id', row.id).maybeSingle()
    filePaths(data, out)
  }
  return [...out]
}
/** A piece's public pictures go before the piece does: once it is gone, nothing would remember which ones were left for anyone to open. */
async function clearPublic(id: string): Promise<'cleared' | 'untouched' | 'failed'> {
  // Asked again, because it may have been restored on another device since this list was loaded. Then nothing is touched, and destroyRow says so.
  const { data, error } = await supabase.from('portfolio_pieces').select('images').eq('id', id).not('deleted_at', 'is', null).maybeSingle()
  if (!error && !data?.images.length) return 'untouched'
  if (!error && await removeFiles((data!.images as PortfolioImage[]).map((i) => i.path), 'portfolio')) return 'cleared'
  toast.error('Its public pictures could not be removed, so the piece was kept in the trash. Try again.')
  return 'failed'
}
/** Resolves to how many went. Failures have already been shown. */
export async function deleteForever(items: TrashItem[], progress?: Progress): Promise<number> {
  const ordered = [...items].sort((a, b) => Number(a.table === 'projects') - Number(b.table === 'projects'))
  const files = new Set<string>()
  let gone = 0
  for (const item of ordered) {
    const shown = item.table === 'portfolio_pieces', mine = shown ? [] : await ownedFiles(item), pictures = shown ? await clearPublic(item.row.id) : 'untouched'
    if (pictures !== 'failed') {
      if (await destroyRow(item.table, item.row.id)) { gone++; mine.forEach((p) => files.add(p)) }
      else if (item.table === 'portfolio_pieces' && pictures === 'cleared') toast.error(`The pictures of “${item.row.title}” are gone, but the piece is still here. Delete it again to finish.`)
    }
    progress?.(gone, ordered.length)
  }
  if (ordered.some((i) => i.table === 'projects')) TRASHABLE.forEach(refresh)
  if (files.size) {
    // Something else may show the same file (a board using an inspiration picture), so keep any still in use.
    try {
      const used = new Set<string>()
      for (const t of ['profiles', 'projects', 'looks', 'patterns', 'notes', 'moodboards', 'inspiration', 'materials', 'fit_profiles'] as const) filePaths(await loadAll(t), used)
      filePaths(await loadAll('sketches', 'id,image_path'), used)
      await removeFiles([...files].filter((p) => !used.has(p)))
    } catch { /* leftover files are harmless; deleting one in use is not */ }
  }
  return gone
}

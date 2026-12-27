// One open board: what is on it, undo history, saving, and tidying up files afterwards.
// It lives outside React so uploads and the last save still finish after she leaves the page.
import { createStore } from 'zustand'
import { queryClient, updateRow, type Patch, type TrashItem } from '@/lib/db'
import { copyFile, removeFiles, uploadImage } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { BoardItem, Inspiration, Moodboard, Swatch } from '@/lib/types'
import { cleanItems, placePictures, topOf, type Point } from './model'

interface Snap { items: BoardItem[]; palette: Swatch[] }
export interface BoardState extends Snap {
  ready: boolean; title: string; project_id: string | null; selected: Set<string>
  past: Snap[]; future: Snap[]; status: 'saved' | 'saving' | 'failed'; adding: number
}
type Saved = Pick<BoardState, 'title' | 'project_id' | 'items' | 'palette'>
const NONE: Set<string> = new Set()

/** Things she copied. Kept here so pasting works between boards and without a keyboard. */
let clip: { board: string; items: BoardItem[] } | null = null
export const getClip = () => clip
export const setClip = (board: string, items: BoardItem[]) => { clip = { board, items } }

/** Runs `job` over a list, a few at a time, keeping the order of results. */
export async function pool<A, B>(list: A[], job: (a: A) => Promise<B>, size = 3): Promise<B[]> {
  const out: B[] = []; let next = 0
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await job(list[i]) } }))
  return out
}

export class BoardSession {
  readonly store = createStore<BoardState>(() => ({ ready: false, title: '', project_id: null, items: [], palette: [], selected: NONE, past: [], future: [], status: 'saved', adding: 0 }))
  private refs = 0
  private rev = 0
  private savedRev = 0
  private sentRev = 0
  private known = ''
  private base: Saved | null = null
  private saving: Promise<boolean> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private gesture: Snap | null = null
  private waiting: (() => void)[] = []
  private group: string | null = null
  private jobs = new Set<Promise<unknown>>()
  private seen = new Set<string>()
  private own = new Set<string>()
  readonly id: string
  constructor(id: string) { this.id = id }

  get now() { return this.store.getState() }
  get unsaved() { return this.rev !== this.savedRev || this.now.adding > 0 }

  /** Takes in the stored row: the first load, and later changes from another device when nothing here is unsaved. */
  receive(row: Moodboard) {
    const s = this.now
    if (s.ready && (this.unsaved || this.gesture || row.updated_at <= this.known)) return
    this.known = row.updated_at
    const same = s.ready && JSON.stringify([row.items, row.palette]) === JSON.stringify([s.items, s.palette])
    const items = same ? s.items : cleanItems(row.items), palette = same ? s.palette : Array.isArray(row.palette) ? row.palette : []
    this.base = { title: row.title, project_id: row.project_id, items, palette }
    this.note(items)
    this.store.setState({ ready: true, ...this.base, ...(same ? {} : { past: [], future: [], selected: NONE }) })
  }
  private note(items: BoardItem[]) { for (const i of items) if (i.path) this.seen.add(i.path) }

  // ── Changes ───────────────────────────────────────────────────────────────
  /** Every change goes through here. Changes sharing a `group` in a row become one undo step. */
  commit(change: (s: BoardState) => Partial<Snap>, group: string | null = null) {
    if (this.gesture) { this.waiting.push(() => this.commit(change, group)); return }
    const s = this.now, next = change(s)
    const items = next.items ?? s.items, palette = next.palette ?? s.palette
    if (items === s.items && palette === s.palette) return
    const merge = group !== null && group === this.group
    this.group = group
    this.note(items)
    this.store.setState({ items, palette, future: [], past: merge ? s.past : [...s.past.slice(-199), { items: s.items, palette: s.palette }] })
    this.touch()
  }
  setDetails(d: Partial<Pick<BoardState, 'title' | 'project_id'>>) { this.store.setState(d); this.touch() }
  private touch() {
    this.rev++
    this.store.setState({ status: 'saving' })
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), 700)
  }
  select(ids: Iterable<string>) { const next = new Set(ids); this.store.setState({ selected: next.size ? next : NONE }) }

  // Dragging: show every step, record one.
  begin() { this.gesture ??= { items: this.now.items, palette: this.now.palette } }
  preview(changed: Map<string, BoardItem>) { if (this.gesture) this.store.setState((s) => ({ items: s.items.map((i) => changed.get(i.id) ?? i) })) }
  end() {
    const from = this.gesture; this.gesture = null
    if (from && from.items !== this.now.items) {
      this.group = null
      this.store.setState((s) => ({ past: [...s.past.slice(-199), from], future: [] }))
      this.touch()
    }
    this.waiting.splice(0).forEach((run) => run())
  }
  cancel() { if (this.gesture) { this.store.setState({ items: this.gesture.items }); this.gesture = null } this.waiting.splice(0).forEach((run) => run()) }

  undo() { this.step('past', 'future') }
  redo() { this.step('future', 'past') }
  private step(from: 'past' | 'future', to: 'past' | 'future') {
    const s = this.now, snap = s[from][s[from].length - 1]
    if (!snap || this.gesture) return
    const ids = new Set(snap.items.map((i) => i.id))
    this.group = null
    this.store.setState({ ...snap, [from]: s[from].slice(0, -1), [to]: [...s[to], { items: s.items, palette: s.palette }], selected: new Set([...s.selected].filter((i) => ids.has(i))) })
    this.touch()
  }

  /** Puts items on top of the others and selects them. */
  insert(items: BoardItem[]) {
    if (!items.length) return
    this.commit((s) => { const z = topOf(s.items); return { items: [...s.items, ...items.map((i, k) => ({ ...i, z: z + k + 1 }))] } })
    this.select(items.map((i) => i.id))
  }

  // ── Pictures ──────────────────────────────────────────────────────────────
  /** Work that must finish before the board counts as saved. */
  private async during<T>(count: number, job: () => Promise<T>): Promise<T> {
    this.store.setState((s) => ({ adding: s.adding + count }))
    const p = job(); this.jobs.add(p)
    try { return await p } finally { this.jobs.delete(p); this.store.setState((s) => ({ adding: s.adding - count })) }
  }
  async addFiles(files: Blob[], at: Point): Promise<BoardItem[]> {
    const pictures = files.filter((f) => f.type.startsWith('image/'))
    if (pictures.length < files.length) toast.error(pictures.length ? 'Some files were not pictures, so they were left out.' : 'Only pictures can go on a board. Use PNG, JPG or WebP files.')
    if (!pictures.length) return []
    return this.during(pictures.length, async () => {
      const done = (await pool(pictures, (f) => uploadImage(f, 'boards'))).filter((u) => u !== null)
      const items = placePictures(done, at); this.insert(items); return items
    })
  }
  async addInspiration(rows: Inspiration[], at: Point): Promise<BoardItem[]> {
    return this.during(rows.length, async () => {
      const copies = await pool(rows, async (r) => { const path = await copyFile(r.image_path); if (path && path !== r.image_path) this.own.add(path); return path ? { path, width: r.width, height: r.height } : null })
      const items = placePictures(copies.filter((c) => c !== null), at); this.insert(items); return items
    })
  }
  /** Pictures from another board get their own copy of the file. */
  async paste(from: string, items: BoardItem[], move: Point): Promise<BoardItem[]> {
    const place = (i: BoardItem): BoardItem => ({ ...i, id: crypto.randomUUID(), x: i.x + move.x, y: i.y + move.y })
    if (from === this.id) { const out = items.map(place); this.insert(out); return out }
    return this.during(items.length, async () => {
      const out = (await pool(items, async (i) => { if (i.type !== 'image') return place(i); const path = await copyFile(i.path!); if (path && path !== i.path) this.own.add(path); return path ? { ...place(i), path } : null })).filter((i) => i !== null)
      this.insert(out); return out
    })
  }

  // ── Saving ────────────────────────────────────────────────────────────────
  flush = (): Promise<boolean> => {
    clearTimeout(this.timer)
    if (this.rev === this.savedRev || !this.base) return Promise.resolve(true)
    if (this.rev === this.sentRev && this.saving) return this.saving
    // What to send is worked out against the last confirmed save, so wait for one that is still on its way.
    if (this.saving) return this.saving.then(() => this.flush())
    if (this.gesture && this.refs) { this.timer = setTimeout(() => void this.flush(), 700); return Promise.resolve(false) }
    const rev = (this.sentRev = this.rev), { items, palette, title, project_id } = this.now, base = this.base
    const patch: Patch<'moodboards'> = {}
    if (items !== base.items) patch.items = items
    if (palette !== base.palette) patch.palette = palette
    if (project_id !== base.project_id) patch.project_id = project_id
    const name = title.trim() || base.title
    if (name !== base.title) patch.title = name
    if (!Object.keys(patch).length) { this.savedRev = rev; this.store.setState({ status: 'saved' }); return Promise.resolve(true) }
    this.store.setState({ status: 'saving' })
    const run: Promise<boolean> = updateRow('moodboards', this.id, patch).then((row) => {
      if (this.saving === run) this.saving = null
      if (row) {
        this.savedRev = Math.max(this.savedRev, rev); this.base = { items, palette, project_id, title: name }
        if (row.updated_at > this.known) this.known = row.updated_at
        if (this.rev === rev) this.store.setState({ status: 'saved' })
      } else { this.sentRev = this.savedRev; if (this.rev === rev) this.store.setState({ status: 'failed' }); if (!this.refs) this.timer = setTimeout(() => void this.close(), 20_000) }
      return Boolean(row)
    })
    return (this.saving = run)
  }

  attach = () => {
    this.refs++
    const hide = () => void this.flush(), hidden = () => { if (document.visibilityState === 'hidden') hide() }
    const warn = (e: BeforeUnloadEvent) => { if (this.unsaved) { hide(); e.preventDefault() } }
    addEventListener('pagehide', hide); addEventListener('online', hide); addEventListener('beforeunload', warn); document.addEventListener('visibilitychange', hidden)
    return () => {
      removeEventListener('pagehide', hide); removeEventListener('online', hide); removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hidden)
      this.refs--; void this.close()
    }
  }
  private async close() {
    if (this.refs) return
    // StrictMode and quick returns to the board re-attach before this continues.
    await Promise.resolve()
    if (this.refs) return
    this.end()
    while (this.jobs.size) await Promise.allSettled([...this.jobs])
    // A failed save keeps the session, so her work is still here when she opens the board again.
    if (!(await this.flush()) || this.refs || this.unsaved) return
    sessions.delete(this.id)
    const kept = new Set([...this.now.items, ...(clip?.items ?? [])].map((i) => i.path))
    const gone = [...this.seen].filter((p) => !kept.has(p) && !this.sharedElsewhere(p))
    if (gone.length) void removeFiles(gone)
  }
  /** True when another board or a saved inspiration uses this file, or when we cannot be sure. */
  private sharedElsewhere(path: string): boolean {
    if (this.own.has(path)) return false
    const boards = queryClient.getQueryData<Moodboard[]>(['moodboards'])
    if (!boards || boards.some((b) => b.id !== this.id && b.items.some((i) => i.path === path))) return true
    if (path.startsWith('boards/')) return false
    const saved = queryClient.getQueryData<Inspiration[]>(['inspiration']), trash = queryClient.getQueryData<TrashItem[]>(['trash'])
    if (!saved || !trash) return true
    return saved.some((r) => r.image_path === path) || trash.some((t) => (t.table === 'inspiration' ? t.row.image_path === path : t.table === 'moodboards' && t.row.id !== this.id && t.row.items.some((i) => i.path === path)))
  }
}

const sessions = new Map<string, BoardSession>()
addEventListener('beforeunload', (e) => { if ([...sessions.values()].some((s) => s.unsaved)) e.preventDefault() })
export const sessionFor = (id: string) => { let s = sessions.get(id); if (!s) sessions.set(id, (s = new BoardSession(id))); return s }
/** The board's session if one is still open or finishing. */
export const liveSession = (id: string) => sessions.get(id)

// The one place that reads and writes tables. Pages use these hooks and never call supabase.from() themselves.
import { QueryClient, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { explain, supabase } from './supabase'
import { toast } from './toast'
import type { SketchFull, TableName, Tables } from './types'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: true } },
})

export const TRASHABLE = ['projects', 'looks', 'sketches', 'patterns', 'notes', 'deadlines', 'tasks', 'moodboards', 'inspiration', 'materials', 'fit_profiles', 'portfolio_pieces'] as const satisfies readonly TableName[]
export type TrashableTable = (typeof TRASHABLE)[number]
const isTrashable = (t: TableName): t is TrashableTable => (TRASHABLE as readonly string[]).includes(t)

// Lists skip the heavy columns.
const COLUMNS: Partial<Record<TableName, string>> = {
  sketches: 'id,project_id,look_id,title,garment_type,image_path,notes,favourite,deleted_at,created_at,updated_at',
  patterns: 'id,project_id,pattern_no,title,category,description,measurements,fabric,notions,image_path,file_path,file_name,stage,seam_allowance_mm,pieces_list,size_chart,deleted_at,created_at,updated_at',
  notes: 'id,project_id,title,category,look_ref,body,doc,pinned,deleted_at,created_at,updated_at',
}
const ORDER: Partial<Record<TableName, [column: string, ascending: boolean]>> = {
  looks: ['position', true], tasks: ['position', true], deadlines: ['due_on', true], portfolio_pieces: ['position', true],
  time_entries: ['started_at', false], notes: ['updated_at', false], sketches: ['updated_at', false],
}

export type Row<T extends TableName> = T extends 'sketches' ? SketchFull : Tables[T]
export type Insert<T extends TableName> = Partial<Row<T>>
export type Patch<T extends TableName> = Partial<Omit<Row<T>, 'id' | 'created_at' | 'updated_at'>>

const PAGE = 1000
/** Reads a table. If a save lands while reading, reads again so an old answer can't undo it on screen. */
async function fetchRows<T extends TableName>(table: T): Promise<Tables[T][]> {
  for (let tries = 0; ; tries++) {
    const seen = saves.get(table) ?? 0
    const rows = await readAll(table)
    if (pending.get(table)) { stale.add(table); if (tries >= 2) return rows }
    else if ((saves.get(table) ?? 0) === seen || tries >= 2) return rows
  }
}
async function readAll<T extends TableName>(table: T): Promise<Tables[T][]> {
  const [col, ascending] = ORDER[table] ?? ['created_at', false]
  const out: Tables[T][] = []
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select(COLUMNS[table] ?? '*')
    if (isTrashable(table)) q = q.is('deleted_at', null)
    const { data, error } = await q.order(col, { ascending }).order('id').range(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data as unknown as Tables[T][]))
    if (data.length < PAGE) return out
  }
}

/** Every live (not trashed) row of a table, shared and cached across the app. `rows` is always an array. */
export function useRows<T extends TableName>(table: T) {
  const q = useQuery({ queryKey: [table], queryFn: () => fetchRows(table) })
  return { rows: q.data ?? (EMPTY as Tables[T][]), loading: q.isPending, error: q.error ? explain(q.error) : null, retry: q.refetch }
}
const EMPTY: never[] = []

/** One full row, including heavy columns such as a sketch's `document`. */
export function useRow<T extends TableName>(table: T, id: string | null | undefined) {
  const q = useQuery({
    queryKey: [table, 'one', id], enabled: Boolean(id), staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select('*').eq('id', id!).maybeSingle()
      if (error) throw error
      return data as Row<T> | null
    },
  })
  return { row: q.data ?? null, loading: q.isPending && Boolean(id), error: q.error ? explain(q.error) : null, retry: q.refetch }
}

// ── Writes ──────────────────────────────────────────────────────────────────
// Changes show immediately and are rolled back with an error message if saving fails.
// Writes to the same row run in order, so a slow early save can never overwrite a later one.
const queues = new Map<string, Promise<unknown>>()
/** Longer saves, such as a sketch with its picture, that signing out should wait for. */
export const jobs = new Set<Promise<unknown>>()
/** Resolves once everything being saved has finished, one way or the other. */
export async function settled() { while (queues.size || jobs.size) { await Promise.allSettled([...queues.values(), ...jobs]); await new Promise((r) => setTimeout(r)) } }
const pending = new Map<TableName, number>()
const stale = new Set<TableName>()
const saves = new Map<TableName, number>()

function enqueue<R>(key: string, job: () => Promise<R>): Promise<R> {
  const run = (queues.get(key) ?? Promise.resolve()).then(job, job)
  queues.set(key, run)
  void run.catch(() => {}).then(() => { if (queues.get(key) === run) queues.delete(key) })
  return run
}
async function tracked<R>(table: TableName, job: () => Promise<R>): Promise<R> {
  pending.set(table, (pending.get(table) ?? 0) + 1)
  // Cancelling a first load must not leave the page waiting for it, so it is asked for again once the save is done.
  if (queryClient.isFetching({ queryKey: [table], exact: true })) stale.add(table)
  void queryClient.cancelQueries({ queryKey: [table], exact: true })
  try { return await job() } finally {
    saves.set(table, (saves.get(table) ?? 0) + 1)
    const left = (pending.get(table) ?? 1) - 1
    pending.set(table, left)
    if (!left && stale.delete(table)) void queryClient.invalidateQueries({ queryKey: [table] })
  }
}
/** Called for changes made on another device, and after failures. Waits until local saves settle. */
export function refresh(table: TableName) {
  if (isTrashable(table)) void queryClient.invalidateQueries({ queryKey: ['trash'] })
  if (pending.get(table)) stale.add(table)
  else void queryClient.invalidateQueries({ queryKey: [table] })
}
const patchList = <T extends TableName>(table: T, fn: (rows: Tables[T][]) => Tables[T][]) =>
  queryClient.setQueryData<Tables[T][]>([table], (rows) => (rows ? fn(rows) : rows))
const lite = <T extends TableName>(row: Row<T>): Tables[T] => {
  if (!('document' in row)) return row as Tables[T]
  const { document: _omit, ...rest } = row as SketchFull
  return rest as unknown as Tables[T]
}
/** What to say instead of the general message when something there can only be one of is already taken. */
type OnClash = () => void
function fail(table: TableName, error: unknown, onClash?: OnClash): null {
  stale.add(table)
  if (onClash && (error as { code?: string } | null)?.code === '23505') onClash()
  else toast.error(explain(error))
  return null
}

/** Adds a row. Resolves to the saved row, or null if it failed (the person has already been told). */
export function createRow<T extends TableName>(table: T, values: Insert<T>, onClash?: OnClash): Promise<Row<T> | null> {
  const now = new Date().toISOString()
  const id = (values as { id?: string }).id ?? crypto.randomUUID()
  return enqueue(`${table}:${id}`, () => tracked(table, async () => {
    try {
      const row = { created_at: now, ...values, id } as never
      let { data, error } = await supabase.from(table).insert(row).select().single()
      // The first try can arrive while its reply is lost. A repeat with the same id then finishes that save instead of failing for ever.
      if (error?.code === '23505' && error.message.includes('_pkey')) ({ data, error } = await supabase.from(table).upsert(row).select().single())
      if (error) throw error
      const [, ascending] = ORDER[table] ?? ['', false]
      patchList(table, (rows) => { const rest = rows.filter((r) => r.id !== id); return ascending ? [...rest, lite<T>(data as Row<T>)] : [lite<T>(data as Row<T>), ...rest] })
      return data as Row<T>
    } catch (e) { return fail(table, e, onClash) }
  }))
}

/** Changes a row; the screen updates at once. Resolves to the saved row, or null if it failed. */
export function updateRow<T extends TableName>(table: T, id: string, patch: Patch<T>, onClash?: OnClash): Promise<Row<T> | null> {
  patchList(table, (rows) => rows.map((r) => (r.id === id ? { ...r, ...lite<T>(patch as Row<T>), updated_at: new Date().toISOString() } : r)))
  queryClient.setQueryData<Row<T> | null>([table, 'one', id], (r) => (r ? ({ ...r, ...patch } as Row<T>) : r))
  return enqueue(`${table}:${id}`, () => tracked(table, async () => {
    try {
      const { data, error } = await supabase.from(table).update(patch as never).eq('id', id).select().single()
      if (error) throw error
      return data as Row<T>
    } catch (e) { void queryClient.invalidateQueries({ queryKey: [table, 'one', id] }); return fail(table, e, onClash) }
  }))
}

/** Moves a row to the trash and offers Undo. `label` is what the message calls it, e.g. the title. */
export async function trashRow(table: TrashableTable, id: string, label: string): Promise<boolean> {
  patchList(table, (rows) => rows.filter((r) => r.id !== id))
  const row = await updateRow(table, id, { deleted_at: new Date().toISOString() } as never)
  void queryClient.invalidateQueries({ queryKey: ['trash'] })
  if (!row) return false
  toast.ok(`Moved ${label ? `"${label}"` : 'it'} to the trash`, { label: 'Undo', run: () => void restoreRow(table, id) })
  return true
}
export async function restoreRow(table: TrashableTable, id: string): Promise<boolean> {
  const row = await updateRow(table, id, { deleted_at: null } as never)
  stale.delete(table)
  await Promise.all([queryClient.invalidateQueries({ queryKey: [table] }), queryClient.invalidateQueries({ queryKey: ['trash'] })])
  return Boolean(row)
}
/** Deletes for good. Remove the row's files with removeFiles() after this succeeds. */
export function destroyRow(table: TableName, id: string): Promise<boolean> {
  return enqueue(`${table}:${id}`, () => tracked(table, async () => {
    // Only what is still in the trash: it may have been restored on another device since this list was loaded.
    const q = supabase.from(table).delete().eq('id', id)
    const { data, error } = await (isTrashable(table) ? q.not('deleted_at', 'is', null) : q).select('id')
    if (error) { fail(table, error); return false }
    if (!data.length && isTrashable(table)) { stale.add(table); void queryClient.invalidateQueries({ queryKey: ['trash'] }); toast.info('That is no longer in the trash, so it was left alone'); return false }
    patchList(table, (rows) => rows.filter((r) => r.id !== id))
    void queryClient.invalidateQueries({ queryKey: ['trash'] })
    return true
  }))
}

export type TrashItem = { [T in TrashableTable]: { table: T; row: Tables[T] } }[TrashableTable]
export function useTrash() {
  const q = useQuery({
    queryKey: ['trash'],
    queryFn: async () => {
      const lists = await Promise.all(TRASHABLE.map(async (table) => {
        const { data, error } = await supabase.from(table).select(COLUMNS[table] ?? '*').not('deleted_at', 'is', null)
        if (error) throw error
        return (data as unknown as Tables[TrashableTable][]).map((row) => ({ table, row }) as TrashItem)
      }))
      return lists.flat().sort((a, b) => (b.row.deleted_at ?? '').localeCompare(a.row.deleted_at ?? ''))
    },
  })
  return { items: q.data ?? [], loading: q.isPending, error: q.error ? explain(q.error) : null, retry: q.refetch }
}

/** Position for something dropped between two neighbours; saves renumbering the whole list. */
export const between = (before: number | undefined, after: number | undefined) =>
  before === undefined && after === undefined ? 1 : before === undefined ? after! - 1 : after === undefined ? before + 1 : (before + after) / 2

/** Collections by id, for showing names and colours next to linked items. */
export function useProjectMap() {
  const { rows } = useRows('projects')
  return useMemo(() => new Map(rows.map((p) => [p.id, p])), [rows])
}
/** Looks to find or choose from. A collection in the trash keeps its looks exactly as they were, so here they are only left out, once it is known which collections remain. */
export function useLooks() {
  const looks = useRows('looks'), projects = useRows('projects')
  const known = !projects.loading && !(projects.error && !projects.rows.length)
  const rows = useMemo(() => {
    if (!known) return looks.rows
    const here = new Set(projects.rows.map((p) => p.id))
    return looks.rows.filter((l) => here.has(l.project_id))
  }, [known, looks.rows, projects.rows])
  return { ...looks, rows }
}

const ALL: TableName[] = [...TRASHABLE, 'profiles', 'time_entries']
/** Keeps this device in step with their others. Returns a function that stops listening. */
export function startLiveSync(): () => void {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const channel = supabase.channel('studio')
  channel.on('postgres_changes', { event: '*', schema: 'public' }, (change) => {
    const table = change.table as TableName
    if (!ALL.includes(table)) return
    // Everyone is told that something was deleted, but only by its id. If it isn't here, it was somebody else's.
    if (change.eventType === 'DELETE' && ![queryClient.getQueryData<{ id: string }[]>([table]), queryClient.getQueryData<TrashItem[]>(['trash'])?.map((i) => i.row)].some((rows) => rows?.some((r) => r.id === change.old.id))) return
    clearTimeout(timers.get(table))
    timers.set(table, setTimeout(() => refresh(table), 400))
  }).subscribe()
  return () => { timers.forEach(clearTimeout); void supabase.removeChannel(channel) }
}

import { Archive, ArchiveRestore, Copy, Pencil, Plus, SearchX, Shirt, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isFinished } from '@/lib/constants'
import { createRow, trashRow, updateRow, useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { copyFile, removeFiles } from '@/lib/images'
import { useGlide } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Look, Project } from '@/lib/types'
import { Button, cx, EmptyState, ErrorState, Menu, PageHeader, SearchInput, Segmented, Select, Skeleton } from '@/ui'
import { letLeave } from './collection/moving'
import { CollectionDialog } from './studio/CollectionDialog'
import { BareHanger, GarmentCard, NewGarment, Rail } from './studio/GarmentCard'

type Show = 'active' | 'finished' | 'archived'
type Sort = 'due' | 'newest' | 'name'
const SHOW: { value: Show; label: string }[] = [{ value: 'active', label: 'Active' }, { value: 'finished', label: 'Finished' }, { value: 'archived', label: 'Archived' }]
const SORT: Record<Sort, string> = { due: 'Due date', newest: 'Newest first', name: 'Name' }
const COMPARE: Record<Sort, (a: Project, b: Project) => number> = {
  due: (a, b) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || b.created_at.localeCompare(a.created_at),
  newest: (a, b) => b.created_at.localeCompare(a.created_at),
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
}
const placeOf = (p: Project): Show => (p.archived_at ? 'archived' : isFinished(p) ? 'finished' : 'active')
const EMPTY: Record<Show, [title: string, text: string]> = {
  active: ['Nothing in progress', 'Start a collection and it hangs here until it’s finished.'],
  finished: ['No finished collections yet', 'A collection moves here when it reaches the last stage, Finished.'],
  archived: ['Nothing archived', 'Archive a collection to put it out of sight without losing anything in it.'],
}

/** Copies a collection and its looks. Every picture gets its own copy. */
async function duplicate(p: Project, looks: Look[]): Promise<Project | null> {
  const cover = p.cover_path ? await copyFile(p.cover_path) : null
  if (p.cover_path && !cover) return null
  const { title, category, season, description, stage_num, palette, due_on, budget } = p
  const row = await createRow('projects', { title: `${title} copy`, category, season, description, stage_num, palette, due_on, budget, cover_path: cover })
  if (!row) { void removeFiles([cover]); return null }
  const copies = await Promise.all(looks.map(async ({ id: _id, created_at: _c, updated_at: _u, deleted_at: _d, ...look }) => {
    const image_path = look.image_path ? await copyFile(look.image_path) : null
    const saved = await createRow('looks', { ...look, project_id: row.id, image_path })
    if (!saved) void removeFiles([image_path])
    return Boolean(saved) && Boolean(image_path) === Boolean(look.image_path)
  }))
  const missed = copies.filter((ok) => !ok).length
  if (missed) toast.error(`${plural(missed, 'look')} could not be copied completely. Check the new collection.`)
  return row
}

export default function Collections() {
  useTitle('Collections')
  const go = useNavigate()
  const { rows, loading, error, retry } = useRows('projects')
  const looks = useRows('looks')
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<{ project: Project | null } | null>(null)
  const [copying, setCopying] = useState<string | null>(null)
  const rail = useGlide<HTMLUListElement>()
  useNewParam(() => setDialog({ project: null }))

  const show = SHOW.find((s) => s.value === params.get('show'))?.value ?? 'active'
  const sort = (params.get('sort') ?? 'due') in SORT ? ((params.get('sort') ?? 'due') as Sort) : 'due'
  const setParam = (key: string, value: string, usual: string) => setParams((p) => { if (value === usual) p.delete(key); else p.set(key, value); return p }, { replace: true })

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return rows.filter((p) => { const text = [p.title, p.category, p.season, p.description].join(' ').toLowerCase(); return words.every((w) => text.includes(w)) })
  }, [rows, query])
  const list = useMemo(() => matches.filter((p) => placeOf(p) === show).sort(COMPARE[sort]), [matches, show, sort])
  const count = (s: Show) => matches.filter((p) => placeOf(p) === s).length
  const elsewhere = SHOW.filter((s) => s.value !== show && count(s.value) > 0)

  const copy = async (p: Project) => {
    if (copying) return
    setCopying(p.id)
    const row = await duplicate(p, looks.rows.filter((l) => l.project_id === p.id))
    setCopying(null)
    if (row) toast.ok('Collection duplicated', { label: 'Open', run: () => go(`/collections/${row.id}`) })
  }
  const archive = async (p: Project, on: boolean) => {
    const set = (v: boolean) => updateRow('projects', p.id, { archived_at: v ? new Date().toISOString() : null })
    if (await set(on)) toast.ok(on ? 'Collection archived' : 'Collection unarchived', { label: 'Undo', run: () => void set(!on) })
  }
  const add = () => setDialog({ project: null })
  const [emptyTitle, emptyText] = EMPTY[show]
  return (<>
    <PageHeader title="Collections" actions={<Button variant="primary" icon={Plus} onClick={add}>New collection</Button>} />
    {error ? <ErrorState message={error} retry={retry} /> : (<>
      <div className="mb-5 flex flex-wrap items-center gap-2 sm:gap-3">
        <Segmented className="max-sm:w-full" label="Show" value={show} onChange={(v) => setParam('show', v, 'active')} options={SHOW.map((s) => ({ ...s, count: loading ? undefined : count(s.value) }))} />
        <SearchInput label="Search collections" value={query} onChange={setQuery} className="min-w-34 flex-1 sm:min-w-40 sm:max-w-xs" />
        <Select aria-label="Sort by" value={sort} onChange={(e) => setParam('sort', e.target.value, 'due')} className="w-36 sm:ml-auto sm:w-40">{Object.entries(SORT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
      </div>
      {!loading && !list.length ? (
        query.trim() ? <EmptyState icon={SearchX} title={`No ${show} collections match “${query.trim()}”`} action={<>{elsewhere.map((s) => <Button key={s.value} onClick={() => setParam('show', s.value, 'active')}>Show {count(s.value)} {s.label.toLowerCase()}</Button>)}<Button variant="ghost" onClick={() => setQuery('')}>Clear search</Button></>} />
          : <EmptyState icon={Shirt} title={emptyTitle} action={show === 'active' && <Button variant="primary" icon={Plus} onClick={add}>Add a collection</Button>}>{emptyText}</EmptyState>
      ) : (
        <ul ref={rail} className="marking-paper relative -mx-4 grid grid-cols-2 gap-y-9 overflow-x-clip border-y border-line bg-surface pt-5 pb-7 shadow-soft sm:mx-0 sm:grid-cols-3 sm:rounded-3xl sm:border xl:grid-cols-4">
          {loading ? [0, 1, 2, 3].map((i) => <Peg key={i}><BareHanger /><Skeleton className="garment -mt-7 aspect-[5/7]" /><Skeleton className="mt-3 h-5" /></Peg>) : list.map((p, i) => (
            <Peg key={p.id} id={p.id}><GarmentCard project={p} order={i} menu={<Menu label={`Options for ${p.title}`} items={[
              { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ project: p }) },
              { label: copying === p.id ? 'Duplicating' : 'Duplicate', icon: Copy, disabled: Boolean(copying) || looks.loading || Boolean(looks.error), onSelect: () => void copy(p) },
              { label: p.archived_at ? 'Unarchive' : 'Archive', icon: p.archived_at ? ArchiveRestore : Archive, onSelect: () => void archive(p, !p.archived_at) },
              { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(p.id); void trashRow('projects', p.id, p.title) } },
            ]} />} /></Peg>
          ))}
          {!loading && show === 'active' && !query.trim() && <Peg key="new" id="new"><NewGarment onClick={add} order={list.length} /></Peg>}
        </ul>
      )}
    </>)}
    <CollectionDialog open={Boolean(dialog)} project={dialog?.project} onClose={() => setDialog(null)} />
  </>)
}

/** One place on the wall. The rail pieces join up along a row, and the last one runs on to the edge. What hangs there glides along when the wall is sorted. */
function Peg({ id, children }: { id?: string; children: ReactNode }) {
  // Moving a card on the page would hang it up all over again, so its arrival is switched off once it has happened.
  const [hung, setHung] = useState(false)
  useEffect(() => { const t = setTimeout(() => setHung(true), 1800); return () => clearTimeout(t) }, [])
  return <li className="group/peg relative min-w-0 px-3 sm:px-6"><Rail className="group-last/peg:-right-[100vw]" /><div data-flip={id} className={cx(hung && '[&_:not(.skeleton)]:animate-none!')}>{children}</div></li>
}

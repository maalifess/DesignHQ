import { FolderPlus, Images, NotebookPen, PencilRuler, Plus, Scissors, Unlink } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PATTERN_STAGE } from '@/lib/constants'
import { updateRow, useRows } from '@/lib/db'
import { ago, plural } from '@/lib/format'
import { toast } from '@/lib/toast'
import type { Moodboard, Project } from '@/lib/types'
import { Button, cx, Dialog, ErrorState, LinkButton, Menu, SearchInput, Skeleton, StudioImage, type Icon } from '@/ui'
import { GlideList, letLeave } from './moving'
import { ofProject } from './shared'

type Kind = 'sketches' | 'moodboards' | 'patterns' | 'notes'
interface Item { id: string; title: string; image?: string | null; detail?: string }
const KINDS: Record<Kind, { title: string; one: string; many: string; icon: Icon; make: string; page: string; empty: string }> = {
  sketches: { title: 'Sketches', one: 'sketch', many: 'sketches', icon: PencilRuler, make: '/sketchbook/new?project=', page: '/sketchbook', empty: 'No sketches here yet.' },
  moodboards: { title: 'Mood boards', one: 'mood board', many: 'mood boards', icon: Images, make: '/boards?new=1&project=', page: '/boards', empty: 'No mood boards here yet.' },
  patterns: { title: 'Patterns', one: 'pattern', many: 'patterns', icon: Scissors, make: '/patterns?new=1&project=', page: '/patterns', empty: 'No patterns here yet.' },
  notes: { title: 'Notes', one: 'note', many: 'notes', icon: NotebookPen, make: '/notes?new=1&project=', page: '/notes', empty: 'No notes here yet.' },
}
const boardImage = (b: Moodboard) => (Array.isArray(b.items) ? b.items : []).find((i) => i.type === 'image' && i.path)?.path ?? null
const name = (title: string | null, one: string) => title?.trim() || `Untitled ${one}`

export function Work({ project }: { project: Project }) {
  const [picking, setPicking] = useState<Kind | null>(null)
  const sketches = useRows('sketches'), boards = useRows('moodboards'), patterns = useRows('patterns'), notes = useRows('notes')
  const toItems: Record<Kind, (mine: boolean) => Item[]> = {
    sketches: (mine) => pick(sketches.rows, project, mine).map((s) => ({ id: s.id, title: name(s.title, 'sketch'), image: s.image_path, detail: s.garment_type ?? undefined })),
    moodboards: (mine) => pick(boards.rows, project, mine).map((b) => ({ id: b.id, title: name(b.title, 'mood board'), image: boardImage(b), detail: plural(Array.isArray(b.items) ? b.items.length : 0, 'item') })),
    patterns: (mine) => pick(patterns.rows, project, mine).map((p) => ({ id: p.id, title: name(p.title, 'pattern'), image: p.image_path, detail: [p.pattern_no, PATTERN_STAGE[p.stage]].filter(Boolean).join(', ') })),
    notes: (mine) => pick(notes.rows, project, mine).map((n) => ({ id: n.id, title: name(n.title, 'note'), detail: n.body?.trim().slice(0, 160) || `Edited ${ago(n.updated_at)}` })),
  }
  const remove = async (kind: Kind, item: Item) => {
    letLeave(item.id)
    const sketch = kind === 'sketches' ? sketches.rows.find((s) => s.id === item.id) : undefined
    const row = sketch ? await updateRow('sketches', item.id, { project_id: null, look_id: null }) : await updateRow(kind, item.id, { project_id: null })
    if (row) toast.ok(`Removed "${item.title}" from the collection`, { label: 'Undo', run: () => void (sketch ? updateRow('sketches', item.id, { project_id: project.id, look_id: sketch.look_id }) : updateRow(kind, item.id, { project_id: project.id })) })
  }
  const section = (kind: Kind, source: { loading: boolean; error: string | null; retry: () => unknown }, body: (items: Item[]) => ReactNode) => (
    <Section key={kind} kind={kind} project={project} items={toItems[kind](true)} source={source} onPick={() => setPicking(kind)}>{body}</Section>
  )
  const menu = (kind: Kind, item: Item, className?: string) => <Menu className={className} label={`Options for ${item.title}`} items={[{ label: 'Remove from collection', icon: Unlink, onSelect: () => void remove(kind, item) }]} />
  const list = (kind: Kind) => (items: Item[]) => (
    <GlideList className="divide-y divide-line">{items.map((i) => (
      <li key={i.id} data-flip={i.id} className="flex items-center gap-2 py-1.5">
        <Link to={`${KINDS[kind].page}/${i.id}`} className="group flex min-h-11 min-w-0 flex-1 items-center gap-3">
          {kind === 'patterns' && <StudioImage path={i.image} alt="" className="size-11 shrink-0 rounded-md transition-[scale] duration-300 ease-out group-hover:scale-106" />}
          <span className="min-w-0"><span className="block truncate font-semibold group-hover:underline">{i.title}</span>{i.detail && <span className="block truncate text-sm text-ink-2">{i.detail}</span>}</span>
        </Link>
        {menu(kind, i)}
      </li>
    ))}</GlideList>
  )
  return (
    <div className="space-y-8">
      {section('sketches', sketches, (items) => (
        <GlideList className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-6">{items.map((i) => <li key={i.id} data-flip={i.id} className="min-w-0"><Link to={`/sketchbook/${i.id}`} className={CARD}><StudioImage path={i.image} alt="" className="aspect-[3/4] w-full bg-surface transition-[scale] duration-500 ease-out group-hover:scale-103" /></Link><div className="mt-1.5 flex items-center"><Link to={`/sketchbook/${i.id}`} className="tap min-w-0 flex-1 truncate font-semibold hover:underline">{i.title}</Link>{menu('sketches', i, '-mr-2')}</div></li>)}</GlideList>
      ))}
      {section('moodboards', boards, (items) => (
        <GlideList className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map((i) => <li key={i.id} data-flip={i.id} className="min-w-0"><Link to={`/boards/${i.id}`} className={CARD}>{i.image ? <StudioImage path={i.image} alt="" className="aspect-[16/9] w-full transition-[scale] duration-500 ease-out group-hover:scale-103" /> : <span className="marking-paper block aspect-[16/9] w-full" />}</Link><div className="mt-1.5 flex items-center gap-2"><Link to={`/boards/${i.id}`} className="tap min-w-0 truncate font-semibold hover:underline">{i.title}</Link><span className="flex-1 text-sm whitespace-nowrap text-ink-2">{i.detail}</span>{menu('moodboards', i, '-mr-2')}</div></li>)}</GlideList>
      ))}
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">{section('patterns', patterns, list('patterns'))}{section('notes', notes, list('notes'))}</div>
      {picking && <Picker kind={picking} project={project} items={toItems[picking](false)} onClose={() => setPicking(null)} />}
    </div>
  )
}
const CARD = 'lift group block overflow-hidden rounded-xl border border-line bg-surface shadow-soft'
const pick = <T extends { project_id: string | null }>(rows: T[], project: Project, mine: boolean) => (mine ? ofProject(rows, project) : rows.filter((r) => !r.project_id))

function Section({ kind, project, items, source, onPick, children }: { kind: Kind; project: Project; items: Item[]; source: { loading: boolean; error: string | null; retry: () => unknown }; onPick: () => void; children: (items: Item[]) => ReactNode }) {
  const k = KINDS[kind]
  return (
    <section aria-label={k.title} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line pb-2">
        <h2 className="flex items-baseline gap-2 font-display text-xl font-bold">{k.title}{items.length > 0 && <span key={items.length} className="pop-in font-sans text-sm font-medium text-ink-2">{items.length}</span>}</h2>
        <div className="flex gap-1"><Button size="sm" variant="ghost" icon={FolderPlus} onClick={onPick} aria-label={`Add existing ${k.many}`}>Add existing</Button><LinkButton size="sm" to={`${k.make}${project.id}`} icon={Plus}>New {k.one}</LinkButton></div>
      </div>
      {source.loading ? <Skeleton className="h-28" /> : source.error && !items.length ? <ErrorState message={source.error} retry={source.retry} /> : items.length ? children(items) : <p className="fade-in flex items-center gap-2 py-3 text-ink-2"><k.icon className="size-4.5" aria-hidden />{k.empty}</p>}
    </section>
  )
}

function Picker({ kind, project, items, onClose }: { kind: Kind; project: Project; items: Item[]; onClose: () => void }) {
  const k = KINDS[kind]
  const [search, setSearch] = useState(''), [chosen, setChosen] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false)
  const found = items.filter((i) => `${i.title} ${i.detail ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()))
  const count = items.filter((i) => chosen.has(i.id)).length
  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const save = async () => {
    setBusy(true)
    const ids = items.filter((i) => chosen.has(i.id)).map((i) => i.id)
    const done = await Promise.all(ids.map((id) => updateRow(kind, id, { project_id: project.id })))
    setBusy(false)
    if (done.every(Boolean)) { toast.ok(`${plural(ids.length, k.one, k.many)[0].toUpperCase()}${plural(ids.length, k.one, k.many).slice(1)} added`); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title={`Add ${k.many}`} onSubmit={() => { if (count) void save() }} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={!count}>{count ? `Add ${plural(count, k.one, k.many)}` : 'Add'}</Button></>}>
      {!items.length ? <p className="py-4 text-ink-2">Every {k.one} already belongs to a collection. To move one, open it and change its collection there.</p> : (<>
        <p className="mb-3 text-ink-2">These don’t belong to a collection yet.</p>
        {items.length > 6 && <SearchInput value={search} onChange={setSearch} label={`Search ${k.many}`} className="mb-3" />}
        {!found.length && <p className="py-4 text-ink-2">Nothing matches “{search}”.</p>}
        <GlideList className="space-y-1">{found.map((i) => (
          <li key={i.id} data-flip={`pick-${i.id}`}><label className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-1.5 transition-[background-color,border-color,scale] duration-200 active:scale-99', chosen.has(i.id) ? 'border-chalk bg-chalk-soft' : 'border-line hover:bg-sunk/60')}>
            <input type="checkbox" checked={chosen.has(i.id)} onChange={() => toggle(i.id)} className="size-4.5 shrink-0 accent-(--wine)" />
            {i.image && <StudioImage path={i.image} alt="" className="size-10 shrink-0 rounded" />}
            <span className="min-w-0"><span className="block truncate font-semibold">{i.title}</span>{i.detail && <span className="block truncate text-sm text-ink-2">{i.detail}</span>}</span>
          </label></li>
        ))}</GlideList>
      </>)}
    </Dialog>
  )
}

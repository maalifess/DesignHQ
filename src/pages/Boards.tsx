import { CopyPlus, FolderInput, Images, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { createRow, trashRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { ago, plural } from '@/lib/format'
import { copyFile, removeFiles } from '@/lib/images'
import { useGlide, useStagger } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Moodboard } from '@/lib/types'
import { Button, EmptyState, ErrorState, Menu, PageHeader, SearchInput, Segmented, Select, Skeleton, Swatches } from '@/ui'
import { BoardDetails } from './board/dialogs'
import { InspirationWall } from './board/Inspiration'
import { Miniature } from './board/ItemView'
import { cleanItems } from './board/model'
import { pool } from './board/session'

type View = 'boards' | 'inspiration'
export default function Boards() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'inspiration' ? 'inspiration' : 'boards'
  const switcher = <Segmented<View> className="max-sm:w-full" label="View" value={view} onChange={(v) => setParams((p) => { if (v === 'boards') p.delete('view'); else p.set('view', v); return p }, { replace: true })} options={[{ value: 'boards', label: 'Boards' }, { value: 'inspiration', label: 'Inspiration' }]} />
  return view === 'boards' ? <BoardList switcher={switcher} /> : <InspirationWall switcher={switcher} />
}

async function duplicateBoard(b: Moodboard) {
  const items = cleanItems(b.items), paths = [...new Set(items.flatMap((i) => (i.path ? [i.path] : [])))]
  const copies = await pool(paths, (p) => copyFile(p)), made = copies.filter((c, n): c is string => c !== null && c !== paths[n])
  const map = new Map(paths.map((p, n) => [p, copies[n]]))
  const row = copies.includes(null) ? null : await createRow('moodboards', { title: `${b.title} copy`, description: b.description, background: b.background, project_id: b.project_id, palette: b.palette, items: items.map((i) => ({ ...i, id: crypto.randomUUID(), ...(i.path && { path: map.get(i.path)! }) })) })
  if (row) toast.ok('Board duplicated'); else void removeFiles(made)
}

function BoardList({ switcher }: { switcher: React.ReactNode }) {
  useTitle('Mood boards')
  const navigate = useNavigate(), { rows, loading, error, retry } = useRows('moodboards'), projects = useProjectMap()
  const [q, setQ] = useState(''), [project, setProject] = useState('')
  const [making, setMaking] = useState<{ project_id: string | null } | null>(null), [editing, setEditing] = useState<Moodboard | null>(null), [busy, setBusy] = useState(false), [copying, setCopying] = useState<string | null>(null)
  useNewParam((p) => setMaking({ project_id: p }))
  const used = useMemo(() => [...new Set(rows.map((r) => r.project_id))].flatMap((id) => projects.get(id ?? '') ?? []), [rows, projects])
  const stagger = useStagger(!loading), glide = useGlide<HTMLUListElement>()
  const t = q.trim().toLowerCase()
  const shown = [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).filter((r) => (!project || (project === 'none' ? !r.project_id : r.project_id === project)) && (!t || r.title.toLowerCase().includes(t) || (projects.get(r.project_id ?? '')?.title ?? '').toLowerCase().includes(t)))
  const create = async (v: { title: string; project_id: string | null }) => { setBusy(true); const row = await createRow('moodboards', { ...v, items: [], palette: [] }); setBusy(false); if (row) { setMaking(null); navigate(`/boards/${row.id}`) } }
  const save = async (v: { title: string; project_id: string | null }) => { setBusy(true); const row = await updateRow('moodboards', editing!.id, v); setBusy(false); if (row) { setEditing(null); toast.ok('Details saved') } }
  const make = <Button variant="primary" icon={Plus} onClick={() => setMaking({ project_id: project && project !== 'none' ? project : null })}>Make board</Button>
  return (<>
    <PageHeader title="Mood boards" description="Pin pictures, colours and notes together until the idea is clear." actions={make} />
    <div className="mb-5 flex flex-wrap items-center gap-2 sm:mb-6 sm:gap-3">{switcher}
      {rows.length > 0 && <><SearchInput value={q} onChange={setQ} label="Search boards" className="min-w-34 flex-1 sm:min-w-44 sm:max-w-64" />{used.length > 0 && <Select aria-label="Show boards from" value={project} onChange={(e) => setProject(e.target.value)} className="min-w-34 flex-1 sm:w-52 sm:flex-none"><option value="">All collections</option>{used.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}<option value="none">No collection</option></Select>}</>}
    </div>
    {loading ? <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-4/3 rounded-2xl" />)}</div> : error ? <ErrorState message={error} retry={retry} />
      : !rows.length ? <EmptyState icon={Images} title="Start your first mood board" action={make}>Drop in pictures, pull colours from them, and write down what they make you think of.</EmptyState>
        : !shown.length ? <EmptyState icon={Images} title="No boards match" action={<Button onClick={() => { setQ(''); setProject('') }}>Show all boards</Button>} />
          : <ul ref={glide} className={`relative grid gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 ${stagger}`}>{shown.map((b) => <BoardTile key={b.id} b={b} project={projects.get(b.project_id ?? '')?.title} copying={copying === b.id} onDuplicate={async () => { setCopying(b.id); await duplicateBoard(b); setCopying(null) }} onEdit={() => setEditing(b)} />)}</ul>}
    {making && <BoardDetails heading="Make a board" action="Make board" start={{ title: '', project_id: making.project_id }} busy={busy} onClose={() => setMaking(null)} onSave={(v) => void create(v)} />}
    {editing && <BoardDetails heading="Name and collection" action="Save details" start={editing} busy={busy} onClose={() => setEditing(null)} onSave={(v) => void save(v)} />}
  </>)
}

function BoardTile({ b, project, copying, onDuplicate, onEdit }: { b: Moodboard; project?: string; copying: boolean; onDuplicate: () => void; onEdit: () => void }) {
  const items = useMemo(() => cleanItems(b.items), [b.items]), pictures = items.filter((i) => i.type === 'image').length
  return (
    <li data-flip={b.id} className="group relative min-w-0">
      <Link to={`/boards/${b.id}`} aria-label={b.title} className="lift block rounded-2xl">
        <div className="marking-paper relative aspect-4/3 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition-colors duration-200 group-hover:border-line-strong">
          {items.length ? <Miniature items={items} /> : <span className="flex size-full items-center justify-center text-ink-2">Nothing pinned yet</span>}
          {copying && <span role="status" className="fade-in absolute inset-0 flex items-center justify-center bg-surface/80 font-semibold">Copying pictures</span>}
        </div>
      </Link>
      <div className="mt-2.5 flex items-start gap-2"><div className="min-w-0 flex-1">
        <h2 className="font-display text-xl font-bold"><Link to={`/boards/${b.id}`} tabIndex={-1} className="tap block truncate">{b.title}</Link></h2>
        {project && <p className="truncate text-sm">{project}</p>}
        <p className="truncate text-sm text-ink-2">{pictures ? `${plural(pictures, 'picture')}, changed` : 'Changed'} {ago(b.updated_at)}</p>
        <Swatches palette={b.palette.slice(0, 10)} size="sm" className="mt-2" />
      </div>
      <Menu label={`Options for ${b.title}`} items={[{ label: 'Duplicate', icon: CopyPlus, disabled: copying, onSelect: onDuplicate }, { label: 'Name and collection', icon: FolderInput, onSelect: onEdit }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trashRow('moodboards', b.id, b.title) }]} /></div>
    </li>
  )
}

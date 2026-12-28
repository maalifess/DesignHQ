import { Archive, ArchiveRestore, Check, ChevronDown, Copy, FileText, Images, LoaderCircle, Pencil, Shirt, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { trashRow, updateRow, useRows } from '@/lib/db'
import { formatDay } from '@/lib/format'
import { isFinished } from '@/lib/constants'
import { calm, useStagger } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Project, Swatch } from '@/lib/types'
import { Chip, cx, DueChip, EmptyState, ErrorState, LinkButton, Menu, Segmented, Skeleton, StudioImage, TapeMeasure, type MenuItem } from '@/ui'
import { CollectionDialog } from '@/pages/studio/CollectionDialog'
import { LineUp } from './LineUp'
import { MaterialsTab } from './MaterialsTab'
import { Plan } from './Plan'
import { ofProject, type TabId } from './shared'
import { useExport } from './useExport'
import { Work } from './Work'

const TABS: TabId[] = ['lineup', 'work', 'plan', 'materials']

export default function Collection() {
  const { id } = useParams()
  const { rows, loading, error, retry } = useRows('projects')
  const project = rows.find((p) => p.id === id)
  useTitle(project?.title ?? 'Collection')
  if (loading) return <div aria-busy="true" className="space-y-5"><Skeleton className="h-12 w-2/3 max-w-md" /><Skeleton className="h-24 max-w-2xl" /><Skeleton className="h-16" /><Skeleton className="h-96" /></div>
  if (error && !project) return <ErrorState message={error} retry={retry} />
  if (!project) return <EmptyState icon={Shirt} title="This collection isn’t here" action={<><LinkButton to="/collections" variant="primary">See all collections</LinkButton><LinkButton to="/settings">Open settings</LinkButton></>}>It may be in the trash. You can restore it from settings.</EmptyState>
  return <Loaded key={project.id} project={project} />
}

function Loaded({ project }: { project: Project }) {
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState(false)
  const looks = useRows('looks')
  // The tape pulls out to its stage as the page opens.
  const [pulled, setPulled] = useState(calm)
  useEffect(() => { const f = requestAnimationFrame(() => setPulled(true)); return () => cancelAnimationFrame(f) }, [])
  // Looks already on the rail, so coming back to this tab doesn't hang them all up again.
  const [hung] = useState(() => new Set<string>())
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'lineup'
  const setTab = (t: TabId) => setParams((p) => { if (t === 'lineup') p.delete('tab'); else p.set('tab', t); p.delete('look'); return p }, { replace: true })
  return (
    <div>
      <Header project={project} onEdit={() => setEditing(true)} />
      <div className="mt-5 sm:mt-6"><TapeMeasure stage={pulled ? project.stage_num : 0} onChange={(n) => { if (n !== project.stage_num) void updateRow('projects', project.id, { stage_num: n }) }} /></div>
      <Segmented className="mt-4 mb-4 sm:mt-7 sm:mb-5 sm:w-fit" label="Parts of this collection" value={tab} onChange={setTab} options={[{ value: 'lineup', label: 'Line-up', count: looks.loading ? undefined : ofProject(looks.rows, project).length }, { value: 'work', label: 'Work' }, { value: 'plan', label: 'Plan' }, { value: 'materials', label: 'Materials' }]} />
      <div key={tab} className="enter">
        {tab === 'lineup' && <LineUp project={project} hung={hung} />}
        {tab === 'work' && <Work project={project} />}
        {tab === 'plan' && <Plan project={project} />}
        {tab === 'materials' && <MaterialsTab project={project} />}
      </div>
      <CollectionDialog open={editing} onClose={() => setEditing(false)} project={project} onSaved={() => setEditing(false)} />
    </div>
  )
}

function Header({ project, onEdit }: { project: Project; onEdit: () => void }) {
  const navigate = useNavigate()
  const { progress, techPack, lookbook } = useExport(project)
  const archive = async () => {
    const archived_at = project.archived_at ? null : new Date().toISOString()
    if (await updateRow('projects', project.id, { archived_at })) toast.ok(archived_at ? 'Collection archived' : 'Collection back in the studio', archived_at ? { label: 'Undo', run: () => void updateRow('projects', project.id, { archived_at: null }) } : undefined)
  }
  const trash = async () => { if (await trashRow('projects', project.id, project.title)) navigate('/collections') }
  const pdfs = [{ label: 'Tech pack PDF', icon: FileText, onSelect: () => void techPack() }, { label: 'Lookbook PDF', icon: Images, onSelect: () => void lookbook() }] // on a phone these are in the options menu
  return (
    <header className="enter flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-8">
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 font-display text-[1.75rem] leading-tight font-bold break-words sm:text-4xl">{project.title}</h1>
          <Menu className="-mr-2 sm:hidden" label="Collection options" items={menuItems(project, onEdit, archive, trash, pdfs)} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {project.archived_at && <Chip tone="tape">Archived</Chip>}
          {project.category && <Chip tone="wine">{project.category}</Chip>}
          <DueChip day={project.due_on} done={isFinished(project)} />
          {project.due_on && <span className="text-ink-2">Due {formatDay(project.due_on, { weekday: true })}</span>}
        </div>
        {project.season && <p className="mt-2 font-medium break-words">{project.season}</p>}
        {project.description && <Description text={project.description} />}
        <Palette palette={project.palette ?? []} />
        <div className={cx('mt-4 flex items-center gap-2', !progress && 'max-sm:hidden')}>
          {progress ? <span role="status" className="fade-in inline-flex min-h-10.5 items-center gap-2 rounded-md border border-line-strong/70 bg-surface px-4 font-semibold"><LoaderCircle className="size-4 animate-spin" aria-hidden />{progress}</span>
            : <Menu label="Export" className="group inline-flex min-h-10.5 items-center gap-2 rounded-md border border-line-strong/70 bg-surface px-4 font-semibold shadow-[inset_0_1px_0_var(--rim)] transition-[background-color,border-color,scale] duration-200 hover:border-line-strong hover:bg-sunk/60 active:scale-97" trigger={<>Export<ChevronDown className="size-4 transition-[rotate] duration-250 ease-out group-aria-expanded:rotate-180" aria-hidden /></>} items={pdfs} />}
          <span className="hidden sm:block"><Menu label="Collection options" items={menuItems(project, onEdit, archive, trash)} /></span>
        </div>
      </div>
      {project.cover_path && <StudioImage path={project.cover_path} alt={`Cover of ${project.title}`} size="full" className="order-first h-32 w-full rounded-2xl border border-line shadow-lift sm:order-last sm:h-60 sm:w-48 lg:w-56" />}
    </header>
  )
}
function Description({ text }: { text: string }) {
  const [all, setAll] = useState(false)
  const lines = text.split('\n').length, long = text.length > 420 || lines > 5, tall = long || text.length > 150 || lines > 3 // `tall` on a phone
  return <div className="mt-2 max-w-2xl text-ink-2"><p key={String(all)} className={cx('break-words whitespace-pre-line', long && 'fade-in', !all && (long ? 'line-clamp-3 sm:line-clamp-4' : tall && 'max-sm:line-clamp-3'))}>{text}</p>{tall && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={cx('min-h-10 font-semibold text-accent hover:underline', !long && 'sm:hidden')}>{all ? 'Show less' : 'Show all'}</button>}</div>
}
const menuItems = (project: Project, onEdit: () => void, archive: () => void, trash: () => void, pdfs: MenuItem[] = []) => [
  { label: 'Edit collection', icon: Pencil, onSelect: onEdit }, ...pdfs,
  { label: project.archived_at ? 'Take out of archive' : 'Archive', icon: project.archived_at ? ArchiveRestore : Archive, onSelect: archive },
  { label: 'Move to trash', icon: Trash2, danger: true, onSelect: trash },
]

function Palette({ palette }: { palette: Swatch[] }) {
  const [copied, setCopied] = useState<{ i: number; n: number } | null>(null), first = useStagger()
  useEffect(() => { if (copied === null) return; const t = setTimeout(() => setCopied(null), 1600); return () => clearTimeout(t) }, [copied])
  if (!palette.length) return null
  const copy = async (c: Swatch, i: number) => {
    try { await navigator.clipboard.writeText(c.hex); setCopied((c) => ({ i, n: (c?.n ?? 0) + 1 })); toast.ok(`Copied ${c.hex}`) } catch { toast.info(`${c.name} is ${c.hex}`) }
  }
  return (
    <ul aria-label="Palette" className={cx('mt-3 flex gap-2 max-sm:edges max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1 sm:mt-4 sm:flex-wrap', first)}>
      {palette.map((c, i) => { const now = copied?.i === i ? copied.n : 0; return (
        <li key={i} className="shrink-0"><button type="button" onClick={() => void copy(c, i)} title={`Copy ${c.hex}`} aria-label={`Copy ${c.name} ${c.hex}`} className="group flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface py-1 pr-2.5 pl-1 text-left shadow-soft transition-[border-color,scale] duration-200 hover:border-line-strong active:scale-97">
          <span key={now} aria-hidden className={cx('size-8 shrink-0 rounded-md border border-ink/15 transition-[scale] duration-300 ease-spring group-hover:scale-106', now > 0 && 'pop-in')} style={{ background: c.hex }} />
          <span className="max-w-32 truncate text-sm font-medium">{c.name || c.hex}</span>
          {now ? <Check key={now} className="pop-in size-3.5 text-good" strokeWidth={3} aria-hidden /> : <Copy className="size-3.5 text-ink-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />}
        </button></li>) })}
    </ul>
  )
}

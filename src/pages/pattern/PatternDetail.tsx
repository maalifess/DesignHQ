import { ChevronLeft, Copy, FileDown, Scissors, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { trashRow, useProjectMap, useRows, useTrash } from '@/lib/db'
import { useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Pattern } from '@/lib/types'
import { Button, EmptyState, ErrorState, LinkButton, Menu, Segmented, Skeleton } from '@/ui'
import { CheckTab } from './CheckTab'
import { DetailsTab } from './DetailsTab'
import { duplicatePattern } from './duplicate'
import { SaveStatus, TitleInput } from './parts'
import { PiecesTab } from './PiecesTab'
import { SizesTab } from './SizesTab'
import { useAutosave } from './useAutosave'

const TABS = [{ value: 'details', label: 'Details' }, { value: 'pieces', label: 'Pieces' }, { value: 'sizes', label: 'Size chart' }, { value: 'check', label: 'Check the fit' }] as const
type Tab = (typeof TABS)[number]['value']
const Back = () => <Link to="/patterns" className="no-print group -ml-1.5 inline-flex min-h-10 items-center gap-1 rounded-md px-1.5 text-sm font-semibold text-ink-2 transition-colors duration-200 hover:text-ink"><ChevronLeft className="size-4 transition-[translate] duration-250 ease-out group-hover:-translate-x-0.5" aria-hidden />All patterns</Link>

export default function PatternDetail() {
  const { id } = useParams()
  // The list row holds every column, and unlike a single-row read it is protected while saves are in flight.
  const { rows, loading, error, retry } = useRows('patterns')
  const row = rows.find((p) => p.id === id)
  const [leaving, setLeaving] = useState(false)
  if (row) return <Editor key={row.id} row={row} rows={rows} setLeaving={setLeaving} />
  if (loading || leaving) return <><Back /><Skeleton className="mt-2 h-11 w-72 max-w-full" /><Skeleton className="mt-6 h-96" /></>
  return <><Back /><div className="mt-4">{error ? <ErrorState message={error} retry={retry} /> : <EmptyState icon={Scissors} title="This pattern isn't in the drawer" action={<LinkButton to="/patterns" variant="primary">See all patterns</LinkButton>}>It may have been moved to the trash.</EmptyState>}</div></>
}

function Editor({ row, rows, setLeaving }: { row: Pattern; rows: Pattern[]; setLeaving: (v: boolean) => void }) {
  const auto = useAutosave('patterns', row, 'title')
  const inTrash = useTrash()
  const { view: p, edit, settle, flush, state } = auto
  useTitle(p.title || 'Pattern')
  const navigate = useNavigate()
  const projects = useProjectMap()
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t.value === params.get('tab'))?.value ?? 'details'
  const [busy, setBusy] = useState<'pdf' | 'copy' | null>(null)

  const sheet = async () => {
    setBusy('pdf')
    try {
      const { savePatternSheet } = await import('./sheet')
      const lost = await savePatternSheet(auto.current(), p.project_id ? projects.get(p.project_id)?.title ?? null : null)
      if (lost) toast.info('Pattern sheet saved. Some letters could not be shown in the PDF.')
      else toast.ok('Pattern sheet saved')
    } catch { toast.error('The pattern sheet could not be made. Try again.') }
    setBusy(null)
  }
  const duplicate = async () => {
    setBusy('copy')
    const copy = (await flush()) ? await duplicatePattern(auto.current(), rows, inTrash.items) : null
    setBusy(null)
    if (copy) navigate(`/patterns/${copy.id}`)
  }
  const trash = async () => { setLeaving(true); if (await trashRow('patterns', row.id, p.title)) navigate('/patterns'); else setLeaving(false) }

  return (
    <div onBlur={settle}>
      <Back />
      <header className="no-print enter mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="min-w-0 flex-[1_1_18rem]"><TitleInput label="Pattern title" value={p.title} maxLength={160} onChange={(e) => edit({ title: e.target.value })} /></h1>
        <div className="flex items-center gap-1.5"><SaveStatus state={state} retry={() => void flush()} /><Button icon={FileDown} busy={busy === 'pdf'} onClick={() => void sheet()}>Pattern sheet PDF</Button>
          <Menu label="More for this pattern" items={[{ label: 'Duplicate', icon: Copy, onSelect: () => void duplicate(), disabled: busy === 'copy' }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trash() }]} /></div>
      </header>
      <Segmented className="no-print mb-6 w-fit" label="Section" value={tab} onChange={(v) => setParams((s) => { if (v === 'details') s.delete('tab'); else s.set('tab', v); return s }, { replace: true })} options={[...TABS]} />
      <div key={tab} className="enter">{tab === 'details' ? <DetailsTab auto={auto} rows={rows} /> : tab === 'pieces' ? <PiecesTab auto={auto} /> : tab === 'sizes' ? <SizesTab auto={auto} /> : <CheckTab pattern={p} onAddChart={() => setParams({ tab: 'sizes' }, { replace: true })} />}</div>
    </div>
  )
}

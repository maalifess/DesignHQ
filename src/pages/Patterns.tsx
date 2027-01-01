import { Copy, Plus, Scissors, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PATTERN_STAGE } from '@/lib/constants'
import { createRow, trashRow, useProjectMap, useRows, useTrash } from '@/lib/db'
import { plural } from '@/lib/format'
import { useGarmentTypes } from '@/lib/garments'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Pattern, PatternStage } from '@/lib/types'
import { GlideList, letLeave } from '@/pages/collection/moving'
import { duplicatePattern } from '@/pages/pattern/duplicate'
import { GarmentDrawing } from '@/pages/pattern/GarmentDrawing'
import { nextNumber } from '@/pages/pattern/grade'
import { Button, cx, Dialog, EmptyState, ErrorState, Field, Filters, Input, Menu, PageHeader, ProjectSelect, SearchInput, Segmented, Select, Skeleton, StudioImage } from '@/ui'

const STAGE_KEYS = Object.keys(PATTERN_STAGE) as PatternStage[]
const SORTS = { newest: 'Newest first', changed: 'Last changed', number: 'Pattern number', title: 'Title A to Z' } as const
type Sort = keyof typeof SORTS
const FILTERS = ['q', 'category', 'stage', 'sort']
const byText = (a: string | null, b: string | null) => (a ? 0 : 1) - (b ? 0 : 1) || (a ?? '').localeCompare(b ?? '', undefined, { numeric: true, sensitivity: 'base' })
const ORDER: Record<Sort, (a: Pattern, b: Pattern) => number> = {
  newest: (a, b) => b.created_at.localeCompare(a.created_at), changed: (a, b) => b.updated_at.localeCompare(a.updated_at),
  number: (a, b) => byText(a.pattern_no, b.pattern_no), title: (a, b) => byText(a.title, b.title),
}

export default function Patterns() {
  useTitle('Patterns')
  const { rows, loading, error, retry } = useRows('patterns')
  const projects = useProjectMap()
  const navigate = useNavigate()
  // Filters are copied to the address so they survive opening an envelope and coming back.
  // They are not read from it while typing: it updates a beat late and would drop letters.
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState<Record<string, string>>(() => Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ''])))
  const get = (k: string) => filters[k] ?? ''
  const put = (k: string, v: string) => setFilters((f) => ({ ...f, [k]: v }))
  const written = useRef(filters)
  useEffect(() => {
    if (written.current === filters) return
    written.current = filters
    setParams((p) => { for (const k of FILTERS) if (filters[k]) p.set(k, filters[k]); else p.delete(k); return p }, { replace: true })
  }, [filters]) // eslint-disable-line react-hooks/exhaustive-deps
  const [adding, setAdding] = useState<{ project: string | null } | null>(null)
  const [copying, setCopying] = useState<string | null>(null)
  useNewParam((project) => setAdding({ project }))

  const q = get('q'), category = get('category'), stage = STAGE_KEYS.find((s) => s === get('stage')) ?? 'all', sort = get('sort') in SORTS ? (get('sort') as Sort) : 'newest'
  const categories = useMemo(() => [...new Set(rows.map((p) => p.category).filter((c): c is string => Boolean(c)))].sort(), [rows])
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return rows.filter((p) => (!category || p.category === category) && words.every((w) => [p.title, p.pattern_no, p.category, p.fabric, p.description, p.project_id && projects.get(p.project_id)?.title].some((t) => t?.toLowerCase().includes(w))))
  }, [rows, q, category, projects])
  const shown = useMemo(() => found.filter((p) => stage === 'all' || p.stage === stage).sort(ORDER[sort]), [found, stage, sort])
  const inTrash = useTrash()
  const duplicate = async (p: Pattern) => { if (copying) return; setCopying(p.id); const copy = await duplicatePattern(p, rows, inTrash.items); setCopying(null); if (copy) navigate(`/patterns/${copy.id}`) }

  return (<>
    <PageHeader title="Patterns" description="Every block and pattern you've drafted, with its pieces, sizes and PDF." actions={<Button variant="primary" icon={Plus} onClick={() => setAdding({ project: null })}>Add pattern</Button>} />
    {error && !rows.length ? <ErrorState message={error} retry={retry} /> : loading ? <Drawer label="Opening the drawer">{Array.from({ length: 5 }, (_, i) => <li key={i}><Skeleton className="aspect-[5/7] w-full" /></li>)}</Drawer>
      : !rows.length ? <EmptyState icon={Scissors} title="The drawer is empty" action={<Button variant="primary" icon={Plus} onClick={() => setAdding({ project: null })}>Add pattern</Button>}>Add your first block. You can keep its pieces, size chart and PDF together in one envelope.</EmptyState>
        : <>
          <div className="mb-5 grid gap-2 sm:gap-3 lg:flex lg:items-center">
            <Filters active={Boolean(category) || sort !== 'newest'} search={<SearchInput value={q} onChange={(v) => put('q', v)} label="Search patterns" className="lg:w-64" />} between={
              <Segmented className="max-sm:*:px-1.5" label="Stage" value={stage} onChange={(v) => put('stage', v === 'all' ? '' : v)} options={[{ value: 'all', label: 'All', count: found.length }, ...STAGE_KEYS.map((s) => ({ value: s, label: PATTERN_STAGE[s], count: found.filter((p) => p.stage === s).length }))]} />}>
              <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:ml-auto lg:flex">
              <Select aria-label="Category" value={category} onChange={(e) => put('category', e.target.value)} className="lg:w-40"><option value="">All categories</option>{[...new Set([...categories, ...(category ? [category] : [])])].map((c) => <option key={c}>{c}</option>)}</Select>
              <Select aria-label="Sort by" value={sort} onChange={(e) => put('sort', e.target.value === 'newest' ? '' : e.target.value)} className="lg:w-44">{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
              </div>
            </Filters>
          </div>
          {shown.length ? <Drawer label={shown.length === rows.length ? plural(rows.length, 'pattern') : `${shown.length} of ${plural(rows.length, 'pattern')}`}>{shown.map((p) => <Envelope key={p.id} p={p} project={p.project_id ? projects.get(p.project_id)?.title : undefined} busy={copying === p.id} onDuplicate={() => void duplicate(p)} />)}</Drawer>
            : <EmptyState icon={Scissors} title="Nothing filed under that" action={<Button onClick={() => setFilters({})}>Clear filters</Button>}>Try a different word, category or stage.</EmptyState>}
        </>}
    {adding && <NewPattern rows={rows} project={adding.project} onClose={() => setAdding(null)} />}
  </>)
}

/** The tray the envelopes stand in, with a label plate on its front lip. */
function Drawer({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label="Pattern drawer" className="enter overflow-hidden rounded-2xl border border-line-strong/60 bg-sunk shadow-soft">
      <GlideList className="grid grid-cols-2 gap-x-3.5 gap-y-7 p-3.5 pt-6 shadow-[inset_0_12px_18px_-14px_rgb(var(--shade)/0.55)] sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] sm:gap-x-6 sm:gap-y-9 sm:p-6 sm:pt-8">{children}</GlideList>
      <div className="flex justify-center border-t border-line-strong/60 bg-surface py-2.5"><p key={label} className="fade-in rounded-xs border-2 border-line-strong/70 bg-paper px-4 py-0.5 text-sm font-semibold tabular-nums">{label}</p></div>
    </section>
  )
}

/** Tissue folded inside, showing through the thumb notch. It slides up as the envelope is opened. */
const TISSUE = 'absolute -top-1.5 h-14 rounded-t-xs border border-tape-ink/25 bg-tape-soft transition-[translate,rotate] duration-350 ease-spring dark:border-tape/30 dark:bg-[color-mix(in_srgb,var(--tape)_76%,var(--sunk))]'
const NOTCH = 'radial-gradient(circle 17px at 50% 0, transparent 97%, #000)'
function Envelope({ p, project, busy, onDuplicate }: { p: Pattern; project?: string; busy: boolean; onDuplicate: () => void }) {
  const step = STAGE_KEYS.indexOf(p.stage)
  return (
    <li data-flip={p.id} className={cx('group relative min-w-0', busy && 'animate-pulse')}>
      <div aria-hidden className={cx(TISSUE, 'inset-x-4 brightness-94 group-hover:-translate-y-3.5 group-hover:-rotate-2 group-has-[a:focus-visible]:-translate-y-3.5 group-has-[a:focus-visible]:-rotate-2')} />
      <div aria-hidden className={cx(TISSUE, 'inset-x-2.5 group-hover:-translate-y-2 group-hover:rotate-1 group-has-[a:focus-visible]:-translate-y-2 group-has-[a:focus-visible]:rotate-1')} />
      <Link to={`/patterns/${p.id}`} className="relative block h-full rounded-xs drop-shadow-[0_3px_5px_rgb(var(--shade)/0.22)] transition-[filter,translate] duration-350 ease-out group-hover:translate-y-0.5 group-hover:drop-shadow-[0_10px_12px_rgb(var(--shade)/0.3)]">
        <article className="flex h-full flex-col overflow-hidden rounded-xs bg-surface" style={{ maskImage: NOTCH, WebkitMaskImage: NOTCH }}>
          <div className="flex items-end border-b-4 border-wine px-3 pt-6 pb-1.5"><p className={cx('min-w-0 truncate leading-none font-extrabold tracking-tight tabular-nums', p.pattern_no ? 'text-3xl sm:text-4xl' : 'text-lg text-ink-2')}>{p.pattern_no || 'No number'}</p></div>
          {p.image_path ? <StudioImage path={p.image_path} alt="" className="aspect-square w-full" /> : <div className="marking-paper relative aspect-square w-full bg-paper text-ink-2"><GarmentDrawing category={p.category} className="absolute inset-[11%] size-[78%]" /></div>}
          <div className="flex flex-1 flex-col px-3 pt-2.5 pb-3">
            <h2 className="line-clamp-2 font-display text-lg leading-snug font-bold break-words">{p.title}</h2>
            <p className="truncate text-sm text-ink-2">{p.category || 'No category'}</p>
            {project && <p className="truncate text-sm text-ink-2">For {project}</p>}
            <div className="mt-auto pt-3"><p className="text-sm font-semibold">{PATTERN_STAGE[p.stage] ?? 'Draft'}</p><div aria-hidden className="mt-1 grid grid-cols-4 gap-1">{STAGE_KEYS.map((s, i) => <span key={s} className="h-1.5 overflow-hidden rounded-full bg-line">{i <= step && <span className="tape-in block h-full rounded-full bg-wine [animation-duration:0.4s]" style={{ animationDelay: `${250 + i * 110}ms` }} />}</span>)}</div></div>
          </div>
        </article>
      </Link>
      <Menu label={`More for ${p.title}`} className="absolute! top-1 right-1" items={[{ label: 'Duplicate', icon: Copy, onSelect: onDuplicate, disabled: busy }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(p.id); void trashRow('patterns', p.id, p.title) } }]} />
    </li>
  )
}

function NewPattern({ rows, project, onClose }: { rows: Pattern[]; project: string | null; onClose: () => void }) {
  const garments = useGarmentTypes()
  const navigate = useNavigate()
  const trash = useTrash()
  const [title, setTitle] = useState(''), [number, setNumber] = useState<string | null>(null), [category, setCategory] = useState(''), [collection, setCollection] = useState(project)
  const [stage, setStage] = useState<PatternStage>('draft'), [missing, setMissing] = useState(false), [busy, setBusy] = useState(false)
  // Numbers in the trash count as used: those patterns may come back.
  const suggested = useMemo(() => nextNumber([...rows, ...trash.items.flatMap((t) => (t.table === 'patterns' ? [t.row] : []))].map((p) => p.pattern_no)), [rows, trash.items])
  const no = (number ?? suggested).trim()
  const clash = no && rows.find((p) => p.pattern_no?.trim().toLowerCase() === no.toLowerCase())
  const submit = async () => {
    if (!title.trim()) { setMissing(true); return }
    if (busy) return
    setBusy(true)
    const row = await createRow('patterns', { title: title.trim(), pattern_no: no || null, category: category || null, project_id: collection, stage })
    setBusy(false)
    if (row) { toast.ok('Pattern added'); onClose(); navigate(`/patterns/${row.id}`) }
  }
  return (
    <Dialog open onClose={onClose} title="Add pattern" onSubmit={() => void submit()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Add pattern</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2" error={missing && !title.trim() ? 'Give the pattern a title' : null}><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pleated trouser" maxLength={160} /></Field>
        <Field label="Pattern number" hint={clash ? `${clash.title} already uses this number` : undefined}><Input value={number ?? suggested} onChange={(e) => setNumber(e.target.value)} maxLength={24} /></Field>
        <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Choose one</option>{garments.map((g) => <option key={g}>{g}</option>)}</Select></Field>
        <Field label="Collection"><ProjectSelect value={collection} onChange={setCollection} /></Field>
        <Field label="Stage"><Select value={stage} onChange={(e) => setStage(e.target.value as PatternStage)}>{STAGE_KEYS.map((s) => <option key={s} value={s}>{PATTERN_STAGE[s]}</option>)}</Select></Field>
      </div>
    </Dialog>
  )
}

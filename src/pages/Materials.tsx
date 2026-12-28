import { Download, Plus, SearchX, ShoppingBag, ShoppingCart } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { MATERIAL_KIND, MATERIAL_STATUS } from '@/lib/constants'
import { createRow, trashRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { money, slugify, today } from '@/lib/format'
import { copyFile, removeFiles } from '@/lib/images'
import { useGlide, useStagger } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Material, MaterialKind, MaterialStatus } from '@/lib/types'
import { Button, cx, EmptyState, ErrorState, Filters, PageHeader, SearchInput, Segmented, Select, Skeleton } from '@/ui'
import { letLeave, SETTLED } from './collection/moving'
import { Budget } from './materials/Budget'
import { csv, lineTotal, totals } from './materials/calc'
import { MaterialDialog } from './materials/MaterialDialog'
import { MaterialRow } from './materials/Row'
import { Shopping } from './materials/Shopping'
import { CollectionFilter, inCollection, type CollectionChoice } from './notes/CollectionFilter'
import { toCents } from './tools/maths'

type GroupBy = 'status' | 'collection' | 'supplier'
const STATUSES = Object.keys(MATERIAL_STATUS) as MaterialStatus[]

export default function Materials() {
  useTitle('Materials')
  const { currency } = useProfile()
  const { rows, loading, error, retry } = useRows('materials')
  const projects = useProjectMap()
  const [params, setParams] = useSearchParams()
  const [groupBy, setGroupBy] = useState<GroupBy>('status'), [search, setSearch] = useState(''), [kind, setKind] = useState<MaterialKind | ''>(''), [collection, setCollection] = useState<CollectionChoice>('all')
  const [editing, setEditing] = useState<{ material: Material | null; project: string | null } | null>(null)
  useNewParam((project) => setEditing({ material: null, project }))
  const list = useGlide<HTMLDivElement>(), first = useStagger(!loading)
  // A changed material moves to another group as a new row, so it needs telling where its highlight should slide from.
  const [changed, setChanged] = useState<{ id: string; from: MaterialStatus } | null>(null)
  const chosen = collection === 'all' || collection === 'none' ? null : collection
  const project = chosen ? projects.get(chosen) : undefined

  const scoped = useMemo(() => rows.filter((m) => inCollection(collection, m.project_id)), [rows, collection])
  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return scoped.filter((m) => !kind || m.kind === kind).filter((m) => { const hay = `${m.name} ${m.supplier} ${m.colour ?? ''} ${m.notes} ${MATERIAL_KIND[m.kind]} ${projects.get(m.project_id ?? '')?.title ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)) })
  }, [scoped, kind, search, projects])
  const groups = useMemo(() => {
    if (groupBy === 'status') return STATUSES.map((s) => ({ key: s as string, title: MATERIAL_STATUS[s], items: shown.filter((m) => m.status === s) })).filter((g) => g.items.length)
    const by = new Map<string, Material[]>()
    for (const m of shown) { const k = groupBy === 'collection' ? (projects.has(m.project_id ?? '') ? m.project_id! : '') : m.supplier.trim(); by.set(k, [...(by.get(k) ?? []), m]) }
    return [...by].map(([key, items]) => ({ key, title: key ? (groupBy === 'collection' ? projects.get(key)!.title : key) : groupBy === 'collection' ? 'No collection' : 'No supplier', items })).sort((a, b) => Number(!a.key) - Number(!b.key) || a.title.localeCompare(b.title))
  }, [shown, groupBy, projects])
  const sums = totals(scoped)

  const put = (id: string, from: MaterialStatus, status: MaterialStatus) => { setChanged({ id, from }); setTimeout(() => setChanged(null), 500); return updateRow('materials', id, { status }) }
  const setStatus = async (m: Material, status: MaterialStatus) => {
    const row = await put(m.id, m.status, status)
    if (row) toast.ok(`${m.name}: ${MATERIAL_STATUS[status].toLowerCase()}`, { label: 'Undo', run: () => void put(m.id, status, m.status) })
  }
  const duplicate = async (m: Material) => {
    const image_path = m.image_path ? await copyFile(m.image_path) : null
    if (m.image_path && !image_path) return
    const { name, kind: k, status, quantity, unit, unit_cost, supplier, url, colour, notes, project_id } = m
    const row = await createRow('materials', { name: `${name} copy`, kind: k, status, quantity, unit, unit_cost, supplier, url, colour, notes, project_id, image_path })
    if (row) toast.ok('Material duplicated'); else if (image_path) void removeFiles([image_path])
  }
  const exportCsv = () => {
    const lines = shown.map((m) => [m.name, MATERIAL_KIND[m.kind], MATERIAL_STATUS[m.status], Number(m.quantity), m.unit, Number(m.unit_cost), lineTotal(m) / 100, currency, m.supplier, m.url, m.colour, projects.get(m.project_id ?? '')?.title, m.notes])
    const text = csv([['Name', 'Kind', 'Status', 'Quantity', 'Unit', 'Price each', 'Total', 'Currency', 'Supplier', 'Link', 'Colour', 'Collection', 'Notes'], ...lines])
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `materials-${project ? `${slugify(project.title) || 'collection'}-` : ''}${today()}.csv` })
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000)
    toast.ok('List exported')
  }
  const shop = (on: boolean) => { if (on) setParams({ shop: '1' }); else setParams({}, { replace: true }) }

  if (params.get('shop') === '1' && !loading) return <Shopping rows={scoped} currency={currency} scope={project?.title ?? (collection === 'none' ? 'Not in a collection' : 'All collections')} onDone={() => shop(false)} />
  const toBuyCount = scoped.filter((m) => m.status === 'to_buy').length
  return (<>
    <PageHeader title="Materials" description="What to buy, what is on its way, and what it all costs." actions={<>
      {rows.length > 0 && <Button icon={ShoppingCart} disabled={!toBuyCount} onClick={() => shop(true)}>Go shopping</Button>}
      <Button variant="primary" icon={Plus} onClick={() => setEditing({ material: null, project: chosen })}>Add material</Button></>} />
    {loading ? <div className="space-y-3"><Skeleton className="h-32" /><Skeleton className="h-11" /><Skeleton className="h-64" /></div>
      : error && !rows.length ? <ErrorState message={error} retry={retry} />
      : !rows.length ? <EmptyState icon={ShoppingBag} title="Nothing on the list yet" action={<Button variant="primary" onClick={() => setEditing({ material: null, project: null })}>Add the first material</Button>}>Add the cloth, trims and notions you need, with prices, and see what each collection costs.</EmptyState>
      : <>
        <Budget {...sums} currency={currency} budget={project && project.budget !== null && Number(project.budget) > 0 ? toCents(Number(project.budget)) : null} />
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_11rem_14rem]">
          <Filters active={Boolean(kind) || collection !== 'all'} search={<SearchInput className="col-span-2 md:col-span-1" label="Search materials" value={search} onChange={setSearch} />}>
            <Select aria-label="Filter by kind" value={kind} onChange={(e) => setKind(e.target.value as MaterialKind | '')}><option value="">All kinds</option>{Object.entries(MATERIAL_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <CollectionFilter value={collection} onChange={setCollection} />
          </Filters>
        </div>
        <div className="mb-5 flex items-center justify-between gap-2">
          <Segmented label="Group by" value={groupBy} onChange={setGroupBy} options={[{ value: 'status', label: 'Status' }, { value: 'collection', label: 'Collection' }, { value: 'supplier', label: 'Supplier' }]} />
          <Button variant="ghost" icon={Download} disabled={!shown.length} onClick={exportCsv} title="Export list" className="max-sm:w-11 max-sm:px-0"><span className="max-sm:sr-only">Export list</span></Button>
        </div>
        {!shown.length ? <EmptyState icon={SearchX} title={scoped.length ? 'No materials match' : 'Nothing here yet'} action={scoped.length ? <Button onClick={() => { setSearch(''); setKind('') }}>Clear search</Button> : <><Button variant="primary" onClick={() => setEditing({ material: null, project: chosen })}>Add material</Button><Button onClick={() => setCollection('all')}>See all collections</Button></>}>{scoped.length ? 'Try another word or kind.' : 'Add the first thing this collection needs.'}</EmptyState>
          : <div ref={list} className={cx('relative space-y-6', first || SETTLED)}>{groups.map((g) => (
            <section key={g.key || 'none'} aria-label={g.title}>
              <h2 data-flip={`${groupBy}-${g.key}`} className="mb-2 flex items-baseline justify-between gap-3 px-1"><span className="min-w-0 truncate font-display text-xl font-bold">{g.title} <span className="font-sans text-sm font-semibold text-ink-2">{g.items.length}</span></span><span className="shrink-0 text-sm font-semibold text-ink-2 tabular-nums">{money(g.items.reduce((n, m) => n + lineTotal(m), 0) / 100, currency)}</span></h2>
              <ul className="rounded-2xl border border-line bg-surface shadow-soft">{g.items.map((m) => <MaterialRow key={m.id} m={m} from={changed?.id === m.id ? changed.from : undefined} currency={currency} collection={groupBy === 'collection' ? undefined : projects.get(m.project_id ?? '')?.title} onEdit={() => setEditing({ material: m, project: m.project_id })} onStatus={(s) => void setStatus(m, s)} onDuplicate={() => void duplicate(m)} onTrash={() => { letLeave(m.id); void trashRow('materials', m.id, m.name) }} />)}</ul>
            </section>))}</div>}
      </>}
    {editing && <MaterialDialog material={editing.material} project={editing.project} onClose={() => setEditing(null)} onAdded={(m) => { setSearch(''); setKind(''); if (!inCollection(collection, m.project_id)) setCollection('all') }} />}
  </>)
}

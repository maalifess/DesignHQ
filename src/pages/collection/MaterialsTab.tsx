import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { MATERIAL_KIND, MATERIAL_STATUS } from '@/lib/constants'
import { createRow, trashRow, updateRow, useRows } from '@/lib/db'
import { money, num } from '@/lib/format'
import { removeFiles } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Material, MaterialKind, MaterialStatus, Project } from '@/lib/types'
import { Button, cx, Dialog, ErrorState, Field, ImagePicker, Input, LinkButton, Menu, Panel, Select, Skeleton, StudioImage, Textarea, confirm } from '@/ui'
import { GlideList, letLeave, useTally } from './moving'
import { cost, ofProject, readNumber } from './shared'

const ORDER: MaterialStatus[] = ['to_buy', 'ordered', 'in_hand']
const statuses = Object.entries(MATERIAL_STATUS).map(([k, label]) => <option key={k} value={k}>{label}</option>)
const kinds = Object.entries(MATERIAL_KIND).map(([k, label]) => <option key={k} value={k}>{label}</option>)

export function MaterialsTab({ project }: { project: Project }) {
  const { rows, loading, error, retry } = useRows('materials')
  const { currency } = useProfile()
  const [editing, setEditing] = useState<Material | null>(null)
  const mine = ofProject(rows, project).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.created_at.localeCompare(b.created_at))
  if (loading) return <Skeleton className="h-72" />
  if (error && !mine.length) return <ErrorState message={error} retry={retry} />
  return (
    <div className="space-y-5">
      <Budget project={project} materials={mine} currency={currency} />
      <Panel title="Materials" action={<LinkButton size="sm" variant="ghost" to="/materials">See the whole shopping list</LinkButton>}>
        <QuickAdd project={project} currency={currency} />
        {!mine.length ? <p className="fade-in py-3 text-ink-2">Nothing here yet. Add the cloth, trims and notions this collection needs, with prices, to see how the budget holds up.</p> : (
          <GlideList className="mt-2 divide-y divide-line">{mine.map((m) => (
            <li key={m.id} data-flip={m.id} className="grid bg-surface grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[1fr_9rem_8rem_2.5rem]">
              <div className="flex min-w-0 items-center gap-3">
                {m.image_path && <StudioImage path={m.image_path} alt="" className="size-11 shrink-0 rounded-md" />}
                <div className="min-w-0"><p className="font-semibold break-words">{m.name}</p><p className="text-sm break-words text-ink-2">{MATERIAL_KIND[m.kind]}, {num(Number(m.quantity) || 0)} {m.unit} at {money(Number(m.unit_cost) || 0, currency)}{m.supplier && ` from ${m.supplier}`}</p></div>
              </div>
              <span className="max-w-36 truncate text-right font-semibold tabular-nums sm:order-2" title={money(cost(m), currency)}>{money(cost(m), currency)}</span>
              <Select aria-label={`Status of ${m.name}`} value={m.status} onChange={(e) => void updateRow('materials', m.id, { status: e.target.value as MaterialStatus })} className="max-w-40 sm:order-1">{statuses}</Select>
              <Menu className="justify-self-end sm:order-3" label={`Options for ${m.name}`} items={[{ label: 'Edit material', icon: Pencil, onSelect: () => setEditing(m) }, /^https?:\/\//i.test(m.url ?? '') && { label: 'Open shop page', icon: ExternalLink, onSelect: () => window.open(m.url!, '_blank', 'noopener') }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(m.id); void trashRow('materials', m.id, m.name) } }]} />
            </li>
          ))}</GlideList>
        )}
      </Panel>
      {editing && <MaterialDialog material={editing} currency={currency} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** Adding decimals drifts by tiny amounts, which could call an exact budget overspent. */
const exact = (n: number) => Math.round(n * 100) / 100
function Budget({ project, materials, currency }: { project: Project; materials: Material[]; currency: string }) {
  const toBuy = exact(materials.filter((m) => m.status === 'to_buy').reduce((s, m) => s + cost(m), 0))
  const bought = exact(materials.filter((m) => m.status !== 'to_buy').reduce((s, m) => s + cost(m), 0))
  const total = exact(toBuy + bought), budget = project.budget === null ? null : Number(project.budget)
  const over = budget !== null && total > budget, shown = useTally(Math.round(total * 100)) / 100
  const scale = Math.max(total, budget ?? 0) || 1
  const pct = (n: number) => `${(n / scale) * 100}%`
  const cash = (n: number) => money(n, currency)
  return (
    <Panel>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0"><p className="text-ink-2">Total for materials</p><p className="font-display text-3xl font-bold break-words tabular-nums sm:text-4xl">{cash(shown)}</p></div>
        <BudgetField project={project} currency={currency} />
      </div>
      {(total > 0 || budget !== null) && <div aria-hidden className="relative mt-5 h-4 overflow-hidden rounded-sm bg-sunk shadow-[inset_0_1px_2px_rgb(var(--shade)/0.12)]"><span className="tape-in flex h-full"><span className="h-full bg-wine transition-[width] duration-700 ease-out" style={{ width: pct(bought) }} /><span className="h-full transition-[width] duration-700 ease-out" style={{ width: pct(toBuy), background: 'repeating-linear-gradient(135deg, var(--accent) 0 2px, var(--blush) 2px 7px)' }} /></span>{over && <span className="fade-in absolute inset-y-0 border-l-3 border-tape transition-[left] duration-700 ease-out" style={{ left: pct(budget) }} />}</div>}
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
        <div className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-xs bg-wine" /><dt className="text-ink-2">Bought or ordered</dt><dd className="font-semibold tabular-nums">{cash(bought)}</dd></div>
        <div className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-xs" style={{ background: 'repeating-linear-gradient(135deg, var(--accent) 0 2px, var(--blush) 2px 5px)' }} /><dt className="text-ink-2">Still to buy</dt><dd className="font-semibold tabular-nums">{cash(toBuy)}</dd></div>
        {budget !== null && <div key={String(over)} className={cx('pop-in rounded-full px-3 font-semibold', over ? 'bg-bad-soft text-bad' : 'bg-good-soft text-good')}><dt className="sr-only">Against the budget</dt><dd className="tabular-nums">{over ? `${cash(total - budget)} over budget` : total === budget ? 'Exactly on budget' : `${cash(budget - total)} left in the budget`}</dd></div>}
      </dl>
    </Panel>
  )
}

function BudgetField({ project, currency }: { project: Project; currency: string }) {
  const stored = project.budget === null ? '' : String(Number(project.budget))
  const [text, setText] = useState(stored), [error, setError] = useState<string | null>(null)
  const typing = useRef(false)
  useEffect(() => { if (!typing.current) setText(stored) }, [stored])
  const save = async () => {
    typing.current = false
    const budget = readNumber(text)
    if (text.trim() && budget === null) { setError('Enter an amount, such as 20000.'); return }
    setError(null)
    if (budget !== (project.budget === null ? null : Number(project.budget)) && (await updateRow('projects', project.id, { budget }))) toast.ok(budget === null ? 'Budget removed' : 'Budget saved')
  }
  return <Field label={`Budget (${currency})`} error={error} className="w-44"><Input inputMode="decimal" value={text} placeholder="No budget" onChange={(e) => { typing.current = true; setText(e.target.value); setError(null) }} onBlur={() => void save()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Field>
}

const EMPTY = { name: '', kind: 'fabric' as MaterialKind, quantity: '1', unit: 'm', unit_cost: '' }
function QuickAdd({ project, currency }: { project: Project; currency: string }) {
  const [v, setV] = useState(EMPTY), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const nameBox = useRef<HTMLInputElement>(null)
  const add = async () => {
    const quantity = readNumber(v.quantity || '1'), unit_cost = readNumber(v.unit_cost || '0')
    if (!v.name.trim()) { setError('Give the material a name.'); return }
    if (quantity === null || unit_cost === null) { setError('Quantity and price need to be numbers.'); return }
    setBusy(true); setError(null)
    const row = await createRow('materials', { project_id: project.id, name: v.name.trim(), kind: v.kind, quantity, unit: v.unit.trim(), unit_cost, status: 'to_buy' })
    setBusy(false)
    if (row) { toast.ok('Material added'); setV({ ...EMPTY, kind: v.kind, unit: v.unit }); nameBox.current?.focus() }
  }
  return (
    <form className="border-b border-line pb-4" onSubmit={(e) => { e.preventDefault(); void add() }}>
      <div className="grid grid-cols-6 items-end gap-2 sm:grid-cols-[2.2fr_1.2fr_.8fr_.7fr_1.1fr_auto]">
        <Field label="Material" className="col-span-6 sm:col-span-1"><Input ref={nameBox} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Silk organza" /></Field>
        <Field label="Kind" className="col-span-3 sm:col-span-1"><Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as MaterialKind })}>{kinds}</Select></Field>
        <Field label="Amount" className="col-span-3 sm:col-span-1"><Input inputMode="decimal" value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} /></Field>
        <Field label="Unit" className="col-span-3 sm:col-span-1"><Input value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} /></Field>
        <Field label={`Price each (${currency})`} className="col-span-3 sm:col-span-1"><Input inputMode="decimal" value={v.unit_cost} onChange={(e) => setV({ ...v, unit_cost: e.target.value })} placeholder="0" /></Field>
        <Button type="submit" icon={Plus} busy={busy} className="col-span-6 sm:col-span-1">Add material</Button>
      </div>
      {error && <p role="alert" className="enter mt-2 text-sm text-bad">{error}</p>}
    </form>
  )
}

function MaterialDialog({ material: m, currency, onClose }: { material: Material; currency: string; onClose: () => void }) {
  const [v, setV] = useState({ name: m.name, kind: m.kind, status: m.status, quantity: num(Number(m.quantity) || 0, 3), unit: m.unit, unit_cost: num(Number(m.unit_cost) || 0), supplier: m.supplier, url: m.url ?? '', colour: m.colour ?? '', notes: m.notes, image_path: m.image_path })
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const uploads = useRef<string[]>([])
  const text = (k: 'name' | 'quantity' | 'unit' | 'unit_cost' | 'supplier' | 'url' | 'colour' | 'notes') => ({ value: v[k], onChange: (e: { target: { value: string } }) => { setV({ ...v, [k]: e.target.value }); setError(null) } })
  const [start] = useState(v), [uploading, setUploading] = useState(false)
  const close = async () => {
    if (busy) return
    if (JSON.stringify(v) !== JSON.stringify(start) && !(await confirm({ title: 'Discard your changes?', body: 'The changes you made to this material will be lost.', action: 'Discard' }))) return
    void removeFiles(uploads.current); onClose()
  }
  const save = async () => {
    const quantity = readNumber(v.quantity || '0'), unit_cost = readNumber(v.unit_cost || '0')
    if (!v.name.trim()) { setError('Give the material a name.'); return }
    if (quantity === null || unit_cost === null) { setError('Amount and price need to be numbers.'); return }
    setBusy(true)
    const row = await updateRow('materials', m.id, { ...v, name: v.name.trim(), quantity, unit_cost, unit: v.unit.trim(), url: v.url.trim() || null, colour: v.colour.trim() || null })
    setBusy(false)
    if (!row) return
    void removeFiles([...uploads.current, m.image_path].filter((p) => p !== row.image_path))
    toast.ok('Material saved'); onClose()
  }
  return (
    <Dialog open onClose={() => void close()} title="Edit material" onSubmit={() => void save()} footer={<><Button onClick={() => void close()}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={uploading}>Save material</Button></>}>
      <div className="space-y-4">
        {error && <p role="alert" className="enter rounded-md bg-bad-soft px-3 py-2 font-medium text-bad">{error}</p>}
        <Field label="Material"><Input {...text('name')} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Kind"><Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as MaterialKind })}>{kinds}</Select></Field><Field label="Status"><Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as MaterialStatus })}>{statuses}</Select></Field></div>
        <div className="grid grid-cols-3 gap-3"><Field label="Amount"><Input inputMode="decimal" {...text('quantity')} /></Field><Field label="Unit"><Input {...text('unit')} /></Field><Field label={`Price (${currency})`}><Input inputMode="decimal" {...text('unit_cost')} /></Field></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Shop" optional><Input {...text('supplier')} /></Field><Field label="Colour" optional><Input {...text('colour')} /></Field></div>
        <Field label="Web page" optional><Input inputMode="url" {...text('url')} placeholder="https://" /></Field>
        <Field label="Notes" optional><Textarea rows={3} {...text('notes')} /></Field>
        <ImagePicker value={v.image_path} folder="materials" onBusy={setUploading} onChange={(p) => { if (p) uploads.current.push(p); setV((s) => ({ ...s, image_path: p })) }} />
      </div>
    </Dialog>
  )
}

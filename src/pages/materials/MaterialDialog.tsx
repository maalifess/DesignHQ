import { useId, useRef, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { MATERIAL_KIND, MATERIAL_STATUS } from '@/lib/constants'
import { createRow, updateRow, useRows } from '@/lib/db'
import { money } from '@/lib/format'
import { removeFiles } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Material, MaterialKind, MaterialStatus } from '@/lib/types'
import { Button, confirm, Dialog, Field, ImagePicker, Input, ProjectSelect, Select, Textarea } from '@/ui'
import { lineCents, parseAmount } from '../tools/maths'
import { safeUrl } from './calc'

const UNITS = ['m', 'cm', 'yd', 'in', 'pcs', 'pack', 'spool', 'roll', 'set', 'card']
const formFor = (m: Material | null, project: string | null) => ({
  name: m?.name ?? '', kind: m?.kind ?? ('fabric' as MaterialKind), status: m?.status ?? ('to_buy' as MaterialStatus), quantity: m ? String(Number(m.quantity)) : '1', unit: m?.unit ?? 'm',
  cost: m ? (Number(m.unit_cost) ? String(Number(m.unit_cost)) : '') : '', supplier: m?.supplier ?? '', url: m?.url ?? '', colour: m?.colour ?? '', image: m?.image_path ?? null, project: m ? m.project_id : project, notes: m?.notes ?? '',
})
type Form = ReturnType<typeof formFor>

/** Mount while open. `material` is null when adding. */
export function MaterialDialog({ material, project, onClose, onAdded }: { material: Material | null; project: string | null; onClose: () => void; onAdded?: (m: Material) => void }) {
  const { currency } = useProfile()
  const { rows } = useRows('materials')
  const listId = useId()
  const [initial] = useState(() => formFor(material, project))
  const [f, setF] = useState<Form>(initial), [errors, setErrors] = useState<Partial<Record<'name' | 'quantity' | 'cost' | 'url', string>>>({}), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false)
  const uploads = useRef<string[]>([])
  const set = (patch: Partial<Form>) => { setF((v) => ({ ...v, ...patch })); setErrors((e) => { const next = { ...e }; for (const k of Object.keys(patch)) delete next[k as keyof typeof next]; return next }) }
  const quantity = parseAmount(f.quantity), cost = f.cost.trim() ? parseAmount(f.cost) : 0
  const suppliers = [...new Set(rows.map((m) => m.supplier.trim()).filter(Boolean))].sort()

  const close = async () => {
    if (busy) return
    const changed = (Object.keys(initial) as (keyof Form)[]).some((k) => f[k] !== initial[k])
    if (changed && !(await confirm({ title: material ? 'Discard your changes?' : 'Discard this material?', body: 'What you typed here has not been added yet.', action: 'Discard' }))) return
    void removeFiles(uploads.current)
    onClose()
  }
  const submit = async () => {
    const bad: typeof errors = {}
    if (!f.name.trim()) bad.name = 'Give it a name.'
    if (!Number.isFinite(quantity) || quantity > 999_999) bad.quantity = 'Enter an amount, such as 2.5.'
    if (!Number.isFinite(cost) || cost > 99_999_999) bad.cost = 'Enter a price, such as 450.'
    const url = f.url.trim() ? safeUrl(f.url) : null
    if (f.url.trim() && !url) bad.url = 'Enter a web address that starts with https://'
    setErrors(bad)
    if (Object.keys(bad).length) return
    const values = {
      name: f.name.trim(), kind: f.kind, status: f.status, quantity: Math.round(quantity * 1000) / 1000, unit: f.unit.trim() || 'pcs', unit_cost: Math.round(cost * 100) / 100,
      supplier: f.supplier.trim(), url, colour: f.colour.trim() || null, image_path: f.image, project_id: f.project, notes: f.notes.trim(),
    }
    setBusy(true)
    const row = material ? await updateRow('materials', material.id, values) : await createRow('materials', values)
    setBusy(false)
    if (!row) return
    void removeFiles([...uploads.current, material?.image_path].filter((p) => p && p !== f.image))
    if (!material) onAdded?.(row)
    toast.ok(material ? 'Material saved' : 'Material added')
    onClose()
  }
  return (
    <Dialog open onClose={() => void close()} title={material ? 'Edit material' : 'Add material'} size="lg" onSubmit={() => void submit()} footer={<><Button onClick={() => void close()}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={uploading}>{material ? 'Save material' : 'Add material'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-6">
        <Field label="Name" error={errors.name} className="sm:col-span-6"><Input autoFocus={!material} value={f.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} placeholder="Silk organza" /></Field>
        <Field label="Kind" className="sm:col-span-3"><Select value={f.kind} onChange={(e) => set({ kind: e.target.value as MaterialKind })}>{Object.entries(MATERIAL_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Status" className="sm:col-span-3"><Select value={f.status} onChange={(e) => set({ status: e.target.value as MaterialStatus })}>{Object.entries(MATERIAL_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-4 sm:col-span-6 sm:grid-cols-4">
          <Field label="Quantity" error={errors.quantity}><Input inputMode="decimal" value={f.quantity} onChange={(e) => set({ quantity: e.target.value })} /></Field>
          <Field label="Unit"><Input list={`${listId}u`} value={f.unit} maxLength={20} onChange={(e) => set({ unit: e.target.value })} /></Field>
          <Field label={`Price each (${currency})`} error={errors.cost}><Input inputMode="decimal" value={f.cost} placeholder="0" onChange={(e) => set({ cost: e.target.value })} /></Field>
          <div className="self-end pb-2.5"><p className="text-sm text-ink-2">Total</p><p className="truncate text-lg leading-tight font-bold tabular-nums">{Number.isFinite(quantity) && Number.isFinite(cost) ? money(lineCents(quantity, cost) / 100, currency) : 'Not yet'}</p></div>
        </div>
        <Field label="Supplier" optional className="sm:col-span-3"><Input list={`${listId}s`} value={f.supplier} maxLength={120} onChange={(e) => set({ supplier: e.target.value })} placeholder="Cloth Market" /></Field>
        <Field label="Colour" optional className="sm:col-span-3"><Input value={f.colour} maxLength={80} onChange={(e) => set({ colour: e.target.value })} placeholder="Ivory" /></Field>
        <Field label="Link" optional error={errors.url} className="sm:col-span-3"><Input inputMode="url" autoCapitalize="none" value={f.url} maxLength={2000} onChange={(e) => set({ url: e.target.value })} placeholder="https://" /></Field>
        <Field label="Collection" optional className="sm:col-span-3"><ProjectSelect value={f.project} onChange={(v) => set({ project: v })} /></Field>
        <Field label="Notes" optional className="sm:col-span-3"><Textarea rows={5} value={f.notes} maxLength={5000} onChange={(e) => set({ notes: e.target.value })} /></Field>
        <ImagePicker onBusy={setUploading} className="sm:col-span-3" folder="materials" value={f.image} onChange={(image) => { if (image) uploads.current.push(image); set({ image }) }} />
        <datalist id={`${listId}u`}>{UNITS.map((u) => <option key={u} value={u} />)}</datalist><datalist id={`${listId}s`}>{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
      </div>
    </Dialog>
  )
}

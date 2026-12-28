import { Copy, Link2, Plus, Trash2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BODY_MEASUREMENTS, LOOK_STATUS } from '@/lib/constants'
import { createRow, updateRow, useRows } from '@/lib/db'
import { useGarmentTypes } from '@/lib/garments'
import { copyFile, removeFiles } from '@/lib/images'
import { useGlide } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { Look, LookStatus, Project, Sketch } from '@/lib/types'
import { Button, confirm, Dialog, Field, IconButton, ImagePicker, Input, Menu, Select, StudioImage, Textarea } from '@/ui'
import { GlideList, letLeave } from './moving'

interface Line { key: number; name: string; value: string }
const blank = { name: '', garment_type: 'Dress', status: 'design' as LookStatus, image_path: null as string | null, fabric: '', description: '', construction: '' }
let nextKey = 1
const lines = (l: Look | null): Line[] => (Array.isArray(l?.measurements) ? l.measurements : []).map((m) => ({ key: nextKey++, name: String(m.name ?? ''), value: String(m.value ?? '') }))
const fields = (l: Look | null) => l ? { name: l.name, garment_type: l.garment_type, status: l.status, image_path: l.image_path, fabric: l.fabric, description: l.description, construction: l.construction } : blank

export function LookDialog({ project, look, nextPosition, onClose, onDuplicate, onTrash }: { project: Project; look: Look | null; nextPosition: number; onClose: () => void; onDuplicate?: () => void; onTrash?: () => void }) {
  const garments = useGarmentTypes()
  const navigate = useNavigate()
  const sketches = useRows('sketches')
  // `start` stays as it was when the dialog opened, so a refresh from another device can't touch what she is typing.
  const [start] = useState(() => ({ values: fields(look), lines: lines(look) }))
  const [v, setV] = useState(start.values), [rows, setRows] = useState(start.lines)
  const [links, setLinks] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false), [copying, setCopying] = useState(false), [error, setError] = useState<string | null>(null)
  const uploads = useRef<string[]>([])
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((s) => ({ ...s, [k]: value }))

  const isLinked = (s: Sketch) => links[s.id] ?? (look !== null && s.look_id === look.id)
  const linked = sketches.rows.filter(isLinked)
  const free = sketches.rows.filter((s) => !isLinked(s) && (!s.look_id || links[s.id] === false) && (!s.project_id || s.project_id === project.id))
  const dirty = JSON.stringify([v, rows]) !== JSON.stringify([start.values, start.lines]) || Object.keys(links).length > 0

  const setImage = (path: string | null) => { if (path) uploads.current.push(path); set('image_path', path) }
  const copySketchPicture = async (s: Sketch) => { setCopying(true); const path = await copyFile(s.image_path!); setCopying(false); if (path) setImage(path) }
  const discard = async () => {
    if (busy) return false
    if (dirty && !(await confirm({ title: 'Leave without saving?', body: 'The changes you made to this look will be lost.', action: 'Leave without saving' }))) return false
    void removeFiles(uploads.current)
    return true
  }
  const close = async () => { if (await discard()) onClose() }
  const save = async () => {
    if (!v.name.trim()) { setError('Give the look a name.'); return }
    setBusy(true)
    const values = { ...v, name: v.name.trim(), measurements: rows.map(({ name, value }) => ({ name: name.trim(), value: value.trim() })).filter((m) => m.name || m.value) }
    const row = look ? await updateRow('looks', look.id, values) : await createRow('looks', { ...values, project_id: project.id, position: nextPosition })
    if (!row) { setBusy(false); return }
    const linkedOk = (await Promise.all(Object.entries(links).map(([id, on]) => updateRow('sketches', id, on ? { look_id: row.id, project_id: project.id } : { look_id: null })))).every(Boolean)
    void removeFiles([...uploads.current, start.values.image_path].filter((p) => p !== row.image_path))
    if (linkedOk) toast.ok(look ? 'Look saved' : 'Look added'); else toast.error('The look was saved, but a sketch could not be linked. Open it and try again.')
    onClose()
  }
  return (
    <Dialog open onClose={() => void close()} title={look ? look.name : 'Add a look'} size="lg" onSubmit={() => void save()}
      footer={<>
        {look && <span className="mr-auto"><Menu label="More for this look" items={[{ label: 'Duplicate', icon: Copy, disabled: dirty, onSelect: () => onDuplicate?.() }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { void removeFiles(uploads.current); onTrash?.() } }]} /></span>}
        <Button onClick={() => void close()}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={copying}>{look ? 'Save look' : 'Add look'}</Button>
      </>}>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-[15rem_1fr]">
        <div className="space-y-4 max-sm:order-last">
          <ImagePicker value={v.image_path} onChange={setImage} folder="looks" onBusy={setCopying} />
          <Linked linked={linked} free={free} hasPicture={Boolean(v.image_path)} copying={copying} onPicture={(s) => void copySketchPicture(s)}
            onLink={(id, on) => setLinks((l) => { const was = look !== null && sketches.rows.find((s) => s.id === id)?.look_id === look.id; const { [id]: _drop, ...rest } = l; return was === on ? rest : { ...rest, [id]: on } })}
            onOpen={async (id) => { if (await discard()) navigate(`/sketchbook/${id}`) }} />
        </div>
        <div className="min-w-0 space-y-4">
          <Field label="Name" error={error}><Input autoFocus={!look} value={v.name} maxLength={160} onChange={(e) => { set('name', e.target.value); setError(null) }} placeholder="Cape and column dress" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Garment type"><Select value={v.garment_type} onChange={(e) => set('garment_type', e.target.value)}><option value="">Not set</option>{[...new Set([...garments, v.garment_type].filter(Boolean))].map((g) => <option key={g}>{g}</option>)}</Select></Field>
            <Field label="Status"><Select value={v.status} onChange={(e) => set('status', e.target.value as LookStatus)}>{Object.entries(LOOK_STATUS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</Select></Field>
          </div>
          <Field label="Fabric" optional><Input value={v.fabric} onChange={(e) => set('fabric', e.target.value)} placeholder="Cotton lawn, silk organza" /></Field>
          <Field label="Description" optional><Textarea rows={3} value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field label="Construction notes" optional><Textarea rows={4} value={v.construction} onChange={(e) => set('construction', e.target.value)} placeholder="Seams, closures, linings, hems" /></Field>
          <Measurements rows={rows} onChange={setRows} />
        </div>
      </div>
    </Dialog>
  )
}

function Measurements({ rows, onChange }: { rows: Line[]; onChange: (rows: Line[]) => void }) {
  const box = useGlide<HTMLDivElement>()
  const edit = (key: number, patch: Partial<Line>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const add = () => { onChange([...rows, { key: nextKey++, name: '', value: '' }]); requestAnimationFrame(() => [...(box.current?.querySelectorAll<HTMLInputElement>('input[data-point]') ?? [])].at(-1)?.focus()) }
  return (
    <div ref={box} role="group" aria-label="Measurements" className="relative">
      <p className="mb-1.5 text-sm font-semibold">Measurements <span className="font-normal text-ink-2">(optional)</span></p>
      <datalist id="look-points">{BODY_MEASUREMENTS.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.key} data-flip={`line-${r.key}`} className="flex items-center gap-2">
            <Input data-point list="look-points" aria-label={`Measurement ${i + 1} name`} value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} placeholder="Centre back length" className="min-w-0 flex-[2]" />
            <Input aria-label={`Measurement ${i + 1} value`} value={r.value} onChange={(e) => edit(r.key, { value: e.target.value })} placeholder="64 cm" className="min-w-0 flex-1" />
            <IconButton icon={X} label={`Remove ${r.name || `measurement ${i + 1}`}`} onClick={() => { letLeave(`line-${r.key}`); onChange(rows.filter((x) => x.key !== r.key)) }} />
          </div>
        ))}
        <Button size="sm" variant="ghost" icon={Plus} data-flip="add" onClick={add}>Add measurement</Button>
      </div>
    </div>
  )
}

function Linked({ linked, free, hasPicture, copying, onLink, onPicture, onOpen }: { linked: Sketch[]; free: Sketch[]; hasPicture: boolean; copying: boolean; onLink: (id: string, on: boolean) => void; onPicture: (s: Sketch) => void; onOpen: (id: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold">Linked sketches</p>
      {linked.length > 0 && <GlideList className="mb-2 space-y-1.5">{linked.map((s) => (
        <li key={s.id} data-flip={s.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface p-1.5 transition-[border-color] duration-200 hover:border-line-strong">
          <button type="button" onClick={() => onOpen(s.id)} className="flex min-w-0 flex-1 items-center gap-2 rounded text-left hover:underline"><StudioImage path={s.image_path} alt="" className="size-10 shrink-0 rounded" /><span className="truncate text-sm font-medium">{s.title}</span></button>
          <Menu className="size-9" label={`Options for ${s.title}`} items={[Boolean(s.image_path) && { label: hasPicture ? 'Use as the picture instead' : 'Use as the picture', disabled: copying, onSelect: () => onPicture(s) }, { label: 'Unlink sketch', icon: X, onSelect: () => { letLeave(s.id); onLink(s.id, false) } }]} />
        </li>
      ))}</GlideList>}
      {free.length > 0 ? <span className="relative block"><Link2 className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-ink-2" aria-hidden /><Select className="[&>select]:pl-9" aria-label="Link a sketch" value="" onChange={(e) => { if (e.target.value) onLink(e.target.value, true) }}><option value="">Link a sketch</option>{free.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</Select></span>
        : !linked.length && <p className="text-sm text-ink-2">Sketches in this collection will show up here to link.</p>}
    </div>
  )
}

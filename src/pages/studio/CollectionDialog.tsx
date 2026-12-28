import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { COLLECTION_CATEGORIES } from '@/lib/constants'
import { createRow, updateRow } from '@/lib/db'
import { colourName, isHex, removeFiles } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Project, Swatch } from '@/lib/types'
import { Button, confirm, Dialog, Field, IconButton, ImagePicker, Input, Select, Textarea } from '@/ui'

interface Props { open: boolean; onClose: () => void; project?: Project | null; onSaved?: (p: Project) => void }

/** Create a collection, or edit one when `project` is given. */
export function CollectionDialog({ open, ...rest }: Props) {
  return open ? <CollectionForm key={rest.project?.id ?? 'new'} {...rest} /> : null
}

type Colour = Swatch & { id: string }
const withId = (c: Swatch): Colour => ({ ...c, id: crypto.randomUUID() })
const NEW_COLOURS = ['#7a0c26', '#2f5f8f', '#f5c330', '#3f7a53', '#d9c8a9', '#33475b', '#c98b94', '#1f2633']

/** '' means no budget; undefined means it isn't a usable number. */
export function parseBudget(text: string): number | null | undefined {
  const clean = text.replace(/[,\s]/g, '')
  if (!clean) return null
  const n = Number(clean)
  return /^\d*\.?\d*$/.test(clean) && Number.isFinite(n) && n < 1e9 ? Math.round(n * 100) / 100 : undefined
}

function CollectionForm({ onClose, project, onSaved }: Omit<Props, 'open'>) {
  const go = useNavigate()
  const { currency, about } = useProfile()
  const [form, setForm] = useState(() => ({
    title: project?.title ?? '', category: project?.category ?? (project ? '' : about.level === 'studying' ? 'Assignment' : 'Collection'), season: project?.season ?? '',
    due: project?.due_on ?? '', budget: project?.budget == null ? '' : String(project.budget), description: project?.description ?? '',
  }))
  const [cover, setCover] = useState(project?.cover_path ?? null)
  const [palette, setPalette] = useState<Colour[]>(() => (project?.palette ?? []).map(withId))
  const [found, setFound] = useState<Swatch[]>([])
  const [errors, setErrors] = useState<{ title?: string; budget?: string }>({})
  const [busy, setBusy] = useState(false)
  const dirty = useRef(false)
  const titleInput = useRef<HTMLInputElement>(null), budgetInput = useRef<HTMLInputElement>(null)

  // Pictures upload as soon as they are chosen, so ones that end up unused are tidied away when the dialog goes.
  const uploads = useRef(new Set<string>())
  const saved = useRef<Project | null>(null), gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => { gone.current = true }
  }, [])

  const set = (patch: Partial<typeof form>) => { dirty.current = true; setForm((f) => ({ ...f, ...patch })) }
  const changePalette = (fn: (p: Colour[]) => Colour[]) => { dirty.current = true; setPalette(fn) }

  const changeCover = (path: string | null) => {
    if (gone.current) {
      // An upload that finished after she saved still belongs to the collection; after a cancel it doesn't.
      if (!path) return
      const row = saved.current
      if (row) void updateRow('projects', row.id, { cover_path: path }).then((ok) => { if (ok && row.cover_path) void removeFiles([row.cover_path]) })
      else void removeFiles([path])
      return
    }
    dirty.current = true
    if (path) uploads.current.add(path)
    else setFound([])
    setCover(path)
  }

  const close = async () => {
    if (busy) return
    if (dirty.current && !(await confirm({ title: 'Discard your changes?', body: project ? 'What you changed here will be lost.' : 'What you typed for this collection will be lost.', action: 'Discard' }))) return
    void removeFiles([...uploads.current])
    onClose()
  }

  const submit = async () => {
    if (busy) return
    const title = form.title.trim(), budget = parseBudget(form.budget)
    const problems = { title: title ? undefined : 'Give it a name.', budget: budget === undefined ? 'Use a number, such as 25000.' : undefined }
    setErrors(problems)
    if (problems.title) return titleInput.current?.focus()
    if (budget === undefined) return budgetInput.current?.focus()
    const values = {
      title, category: form.category || null, season: form.season.trim() || null, due_on: form.due || null, budget,
      description: form.description.trim(), cover_path: cover,
      palette: palette.filter((c) => isHex(c.hex)).map(({ name, hex }) => ({ hex, name: name.trim() || colourName(hex) })),
    }
    setBusy(true)
    const row = project ? await updateRow('projects', project.id, values) : await createRow('projects', { ...values, stage_num: 1 })
    setBusy(false)
    if (!row) return
    saved.current = row
    const unused = [...uploads.current].filter((p) => p !== cover)
    if (project?.cover_path && project.cover_path !== cover) unused.push(project.cover_path)
    void removeFiles(unused)
    toast.ok(project ? 'Collection saved' : 'Collection added', project ? undefined : { label: 'Open', run: () => go(`/collections/${row.id}`) })
    onSaved?.(row)
    onClose()
  }

  const has = (c: Swatch) => palette.some((p) => p.hex.toLowerCase() === c.hex.toLowerCase())
  const mine = (about.palette ?? []).filter((c) => !has(c))
  const fresh = found.filter((c) => !has(c))
  return (
    <Dialog open onClose={() => void close()} title={project ? 'Edit collection' : 'New collection'} size="lg" onSubmit={() => void submit()}
      footer={<><Button onClick={() => void close()}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{project ? 'Save collection' : 'Add collection'}</Button></>}>
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-[1fr_15rem]">
        <div className="min-w-0 space-y-4">
          <Field label="Title" error={errors.title}><Input ref={titleInput} autoFocus maxLength={160} value={form.title} onChange={(e) => { set({ title: e.target.value }); setErrors((x) => ({ ...x, title: undefined })) }} placeholder="Monsoon wedding guest" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category"><Select value={form.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">No category</option>
              {form.category && !COLLECTION_CATEGORIES.includes(form.category) && <option>{form.category}</option>}
              {COLLECTION_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select></Field>
            <Field label="Course or season" optional><Input maxLength={120} value={form.season} onChange={(e) => set({ season: e.target.value })} placeholder="Fashion Design 301" /></Field>
            <Field label="Due date" optional><Input type="date" value={form.due} onChange={(e) => set({ due: e.target.value })} /></Field>
            <Field label={`Budget in ${currency}`} optional error={errors.budget}><Input ref={budgetInput} inputMode="decimal" autoComplete="off" value={form.budget} onChange={(e) => { set({ budget: e.target.value }); setErrors((x) => ({ ...x, budget: undefined })) }} placeholder="25000" /></Field>
          </div>
          <Field label="Description" optional><Textarea rows={3} value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="The idea, the brief, who it is for" /></Field>
        </div>
        <ImagePicker label="Cover picture" folder="covers" value={cover} onChange={changeCover} onUploaded={(u) => { if (!gone.current) setFound(u.palette) }} />
      </div>

      <fieldset className="mt-6 border-t border-line pt-5">
        <legend className="sr-only">Palette</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p aria-hidden className="font-semibold">Palette</p>{!palette.length && <p className="text-sm text-ink-2">Without a cover picture, these colours become the garment on the rail.</p>}</div>
          <Button size="sm" icon={Plus} className="min-h-10" onClick={() => changePalette((p) => { const hex = NEW_COLOURS.find((h) => !p.some((c) => c.hex === h)) ?? '#a9a7b4'; return [...p, withId({ hex, name: colourName(hex) })] })}>Add colour</Button>
        </div>
        {mine.length > 0 && <Offer title="Your colours" colours={mine} add={(list) => changePalette((p) => [...p, ...list.map(withId)])} />}
        {fresh.length > 0 && <Offer title="Colours in your cover picture" colours={fresh} add={(list) => changePalette((p) => [...p, ...list.map(withId)])} />}
        {palette.length > 0 && <ul className="mt-3 grid gap-2 sm:grid-cols-2">{palette.map((c) => <ColourRow key={c.id} colour={c} onChange={(patch) => changePalette((p) => p.map((x) => (x.id === c.id ? { ...x, ...patch } : x)))} onRemove={() => changePalette((p) => p.filter((x) => x.id !== c.id))} />)}</ul>}
      </fieldset>
    </Dialog>
  )
}

const Offer = ({ title, colours, add }: { title: string; colours: Swatch[]; add: (list: Swatch[]) => void }) => (
  <div className="enter mt-3 rounded-xl bg-chalk-soft p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{title}</p><Button size="sm" variant="ghost" className="min-h-10 text-chalk" onClick={() => add(colours)}>Add {colours.length > 1 ? `all ${colours.length}` : 'it'}</Button></div>
    <div className="mt-2 flex flex-wrap gap-2">{colours.map((c) => <button key={c.hex} type="button" onClick={() => add([c])} aria-label={`Add ${c.name}, ${c.hex}`} title={`Add ${c.name}`} className="pop-in size-10 rounded-lg border border-ink/15 transition-[scale,rotate] duration-250 ease-spring hover:scale-112 hover:-rotate-6 active:scale-92" style={{ background: c.hex }} />)}</div>
  </div>
)

function ColourRow({ colour, onChange, onRemove }: { colour: Colour; onChange: (patch: Partial<Swatch>) => void; onRemove: () => void }) {
  // The name follows the colour until she types her own.
  const recolour = (hex: string) => onChange(!colour.name.trim() || colour.name === colourName(colour.hex) ? { hex, name: colourName(hex) } : { hex })
  const name = colour.name || 'colour'
  return (
    <li className="enter flex min-w-0 items-center gap-2">
      <span className="relative size-10 shrink-0 rounded-md border border-ink/15 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-chalk" style={{ background: isHex(colour.hex) ? colour.hex : undefined }}><input type="color" value={isHex(colour.hex) ? colour.hex : '#000000'} onChange={(e) => recolour(e.target.value)} aria-label={`Change ${name}`} className="absolute inset-0 size-full cursor-pointer opacity-0" /></span>
      <input className="control min-w-0 flex-1" maxLength={60} value={colour.name} onChange={(e) => onChange({ name: e.target.value })} aria-label="Colour name" placeholder="Colour name" />
      <IconButton icon={X} label={`Remove ${name}`} onClick={onRemove} />
    </li>
  )
}

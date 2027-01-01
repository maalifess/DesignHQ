import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeft, ArrowRight, Check, GripVertical, ImagePlus, LoaderCircle, Star, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createRow, updateRow, useLooks, useRows } from '@/lib/db'
import { copyFile, removeFiles, uploadImage } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { PortfolioImage, PortfolioPiece, Project } from '@/lib/types'
import { Button, confirm, cx, Dialog, Field, IconButton, Input, Menu, ProjectSelect, StudioImage, Switch, Textarea } from '@/ui'
import { PublicImage } from './PublicImage'

/** saved: already public. studio: hers, copied on save. upload: a temporary private file, copied on save then removed. */
interface Draft { key: string; path: string; alt: string; from: 'saved' | 'studio' | 'upload' }
const yearError = (y: string) => (y.trim() && !(/^\d{4}$/.test(y.trim()) && +y >= 1900 && +y <= 2100) ? 'Use a four-digit year, such as 2026.' : null)

export function useOrderSensors() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
}

/** What screen readers hear while something is being moved, by name and place instead of by id. */
export function orderSpeech(names: Map<string, string>) {
  const ids = [...names.keys()], name = (id: string | number) => names.get(String(id)) ?? 'it', place = (id: string | number) => `place ${ids.indexOf(String(id)) + 1} of ${ids.length}`
  return { announcements: {
    onDragStart: ({ active }: { active: { id: string | number } }) => `Picked up ${name(active.id)}, ${place(active.id)}.`,
    onDragOver: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) => over ? `${name(active.id)} is over ${place(over.id)}.` : undefined,
    onDragEnd: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) => over ? `${name(active.id)} moved to ${place(over.id)}.` : `${name(active.id)} put back.`,
    onDragCancel: ({ active }: { active: { id: string | number } }) => `${name(active.id)} put back.`,
  } }
}

export function PieceEditor({ piece, project, position, onClose }: { piece?: PortfolioPiece; project?: Project; position: number; onClose: () => void }) {
  const [start] = useState(() => ({
    title: piece?.title ?? project?.title ?? '', description: piece?.description ?? project?.description ?? '', credits: piece?.credits ?? '',
    year: String(piece ? piece.year ?? '' : project?.due_on?.slice(0, 4) ?? new Date().getFullYear()), projectId: piece?.project_id ?? project?.id ?? null, visible: piece?.visible ?? true,
    images: (piece?.images ?? []).map((i): Draft => ({ key: i.path, path: i.path, alt: i.alt ?? '', from: 'saved' })).concat(!piece && project?.cover_path ? [{ key: project.cover_path, path: project.cover_path, alt: '', from: 'studio' }] : []),
  }))
  const [form, setForm] = useState(start)
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(0), [tried, setTried] = useState(false), [over, setOver] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const temps = useRef(new Set<string>()) // uploads not used yet; removed when the dialog closes
  const live = useRef(true)
  useEffect(() => { live.current = true; const t = temps.current; return () => { live.current = false; void removeFiles([...t]); t.clear() } }, [])
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const setImages = (fn: (list: Draft[]) => Draft[]) => setForm((f) => ({ ...f, images: fn(f.images) }))
  const titleError = tried && !form.title.trim() ? 'Give the piece a title.' : null, yErr = yearError(form.year)

  const upload = async (list: File[]) => {
    const pics = list.filter((f) => f.type.startsWith('image/'))
    if (!pics.length) { if (list.length) toast.error('Choose picture files, such as PNG, JPG or WebP.'); return }
    setUploading((n) => n + pics.length)
    for (const f of pics) {
      const up = await uploadImage(f, 'temp')
      if (up && live.current) { temps.current.add(up.path); setImages((l) => [...l, { key: up.path, path: up.path, alt: '', from: 'upload' }]) }
      else if (up) void removeFiles([up.path])
      setUploading((n) => n - 1)
    }
  }
  const remove = (d: Draft) => {
    setImages((l) => l.filter((x) => x.key !== d.key))
    if (d.from === 'upload') { temps.current.delete(d.path); void removeFiles([d.path]) }
  }
  const close = async () => {
    if (busy) return
    if (JSON.stringify(form) !== JSON.stringify(start) && !(await confirm({ title: 'Close without saving?', body: 'The changes you made to this piece will be lost.', action: 'Discard changes' }))) return
    onClose()
  }
  const save = async () => {
    setTried(true)
    if (!form.title.trim() || yErr || busy || uploading) return
    setBusy(true)
    const copies: string[] = [], images: PortfolioImage[] = []
    for (const d of form.images) {
      const path = d.from === 'saved' ? d.path : await copyFile(d.path, 'portfolio')
      if (!path) { void removeFiles(copies, 'portfolio'); setBusy(false); return }
      if (d.from !== 'saved') copies.push(path)
      images.push({ path, alt: d.alt.trim() })
    }
    const values = { title: form.title.trim(), description: form.description.trim(), credits: form.credits.trim(), year: form.year.trim() ? Number(form.year) : null, project_id: form.projectId, visible: form.visible, images }
    const row = piece ? await updateRow('portfolio_pieces', piece.id, values) : await createRow('portfolio_pieces', { ...values, position })
    setBusy(false)
    if (!row) { void removeFiles(copies, 'portfolio'); return }
    const kept = new Set(images.map((i) => i.path))
    const cleared = await removeFiles((piece?.images ?? []).map((i) => i.path).filter((p) => !kept.has(p)), 'portfolio')
    if (cleared) toast.ok(piece ? 'Piece saved' : 'Piece added')
    else toast.error('The piece was saved, but a picture you took out can still be opened by anyone who has its direct address.')
    onClose()
  }
  return (
    <Dialog open onClose={() => void close()} title={piece ? 'Edit piece' : 'New piece'} size="xl" onSubmit={() => void save()}
      footer={<><Button onClick={() => void close()} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy} disabled={uploading > 0}>{piece ? 'Save piece' : 'Add piece'}</Button></>}>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="space-y-4">
          <Field label="Title" error={titleError}><Input value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={140} autoFocus={!piece} /></Field>
          <Field label="Description" optional hint="What it is, what you were after, how it was made."><Textarea rows={6} value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-3"><Field label="Year" error={yErr}><Input inputMode="numeric" maxLength={4} value={form.year} onChange={(e) => set({ year: e.target.value })} /></Field><Field label="Collection" optional><ProjectSelect value={form.projectId} onChange={(projectId) => set({ projectId })} /></Field></div>
          <Field label="Credits" optional hint="Photographer, model, tutor, one per line."><Textarea rows={3} value={form.credits} onChange={(e) => set({ credits: e.target.value })} /></Field>
          <Switch checked={form.visible} onChange={(visible) => set({ visible })} label="Show on your page" hint="Turn this off to keep working on it privately." />
        </div>
        <div className="min-w-0 space-y-5" onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void upload([...e.dataTransfer.files]) }}
          onPaste={(e) => { const l = [...e.clipboardData.files]; if (l.length) { e.preventDefault(); void upload(l) } }}>
          <section aria-labelledby="pics">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2"><div><h3 id="pics" className="text-sm font-semibold">Pictures</h3><p className="text-sm text-ink-2">The first picture is the cover.</p></div>
              <input ref={files} type="file" accept="image/*" multiple aria-label="Upload pictures" tabIndex={-1} className="sr-only" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = '' }} />
              <Button size="sm" icon={ImagePlus} busy={uploading > 0} onClick={() => files.current?.click()}>{uploading ? `Uploading ${uploading}` : 'Upload pictures'}</Button></div>
            {form.images.length ? <PictureList images={form.images} setImages={setImages} remove={remove} title={form.title} />
              : <button type="button" disabled={uploading > 0} onClick={() => files.current?.click()} className={cx('flex min-h-36 w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 text-ink-2 transition-colors duration-200 hover:border-chalk hover:text-ink', over ? 'border-chalk bg-chalk-soft' : 'border-line-strong/70')}>{uploading ? <LoaderCircle className="size-6 animate-spin" aria-hidden /> : <ImagePlus className="size-6" aria-hidden />}<span className="font-semibold">Add pictures of this piece</span><span className="text-sm">Drop, paste or choose several at once</span></button>}
          </section>
          {form.projectId && <FromCollection projectId={form.projectId} chosen={form.images} toggle={(path, alt) => { const had = form.images.find((d) => d.key === path); if (had) remove(had); else setImages((l) => [...l, { key: path, path, alt, from: 'studio' }]) }} />}
          <p className="text-sm text-ink-2">Pictures you save here are copied for your public page, even before you publish it. Your originals stay private.</p>
        </div>
      </div>
    </Dialog>
  )
}

function PictureList({ images, setImages, remove, title }: { images: Draft[]; setImages: (fn: (l: Draft[]) => Draft[]) => void; remove: (d: Draft) => void; title: string }) {
  const sensors = useOrderSensors()
  const end = ({ active, over }: DragEndEvent) => { if (over && active.id !== over.id) setImages((l) => arrayMove(l, l.findIndex((d) => d.key === active.id), l.findIndex((d) => d.key === over.id))) }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end} accessibility={orderSpeech(new Map(images.map((d, i) => [d.key, d.alt || `Picture ${i + 1}`])))}><SortableContext items={images.map((d) => d.key)} strategy={rectSortingStrategy}>
      <ul className="grid gap-3 sm:grid-cols-2">{images.map((d, i) => <Picture key={d.key} d={d} index={i} count={images.length} title={title} move={(to) => setImages((l) => arrayMove(l, i, to))} setAlt={(alt) => setImages((l) => l.map((x) => (x.key === d.key ? { ...x, alt } : x)))} remove={() => remove(d)} />)}</ul>
    </SortableContext></DndContext>
  )
}
function Picture({ d, index, count, title, move, setAlt, remove }: { d: Draft; index: number; count: number; title: string; move: (to: number) => void; setAlt: (v: string) => void; remove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: d.key })
  const n = `picture ${index + 1}`
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cx('relative min-w-0 rounded-xl border border-line bg-raised p-2', isDragging ? 'z-10 shadow-float' : 'shadow-soft')}>
      <div className="relative">
        {d.from === 'saved' ? <PublicImage path={d.path} alt={d.alt || `${title || 'Piece'}, ${n}`} className="aspect-[4/3] w-full rounded bg-sunk object-contain" /> : <StudioImage path={d.path} alt={d.alt || `${title || 'Piece'}, ${n}`} fit="contain" className="aspect-[4/3] w-full rounded bg-sunk" />}
        {index === 0 && <span className="pop-in absolute top-2 left-2 rounded-full bg-wine px-2.5 py-0.5 text-xs font-semibold text-on-wine">Cover</span>}
      </div>
      <div className="mt-1 flex items-center justify-between">
        <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Reorder ${n}`} title="Drag to reorder" className="inline-flex size-10 cursor-grab touch-none items-center justify-center rounded-md transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-90 active:cursor-grabbing"><GripVertical className="size-4.5" aria-hidden /></button>
        <Menu label={`More for ${n}`} items={[index > 0 && { label: 'Use as cover', icon: Star, onSelect: () => move(0) }, index > 0 && { label: 'Move earlier', icon: ArrowLeft, onSelect: () => move(index - 1) }, index < count - 1 && { label: 'Move later', icon: ArrowRight, onSelect: () => move(index + 1) }, { label: 'Remove picture', icon: X, danger: true, onSelect: remove }]} />
      </div>
      <Field label="Describe this picture" className="mt-1"><Input value={d.alt} maxLength={240} placeholder="Read aloud to people who can’t see it" onChange={(e) => setAlt(e.target.value)} /></Field>
      <IconButton icon={X} label={`Remove ${n}`} onClick={remove} className="absolute! top-3 right-3 bg-raised/90 shadow-lift" />
    </li>
  )
}

function FromCollection({ projectId, chosen, toggle }: { projectId: string; chosen: Draft[]; toggle: (path: string, alt: string) => void }) {
  const projects = useRows('projects'), looks = useLooks(), sketches = useRows('sketches')
  const options = useMemo(() => {
    const p = projects.rows.find((x) => x.id === projectId)
    return [
      p?.cover_path && { path: p.cover_path, name: 'Cover', alt: p.title },
      ...looks.rows.filter((l) => l.project_id === projectId).sort((a, b) => a.position - b.position).map((l) => l.image_path && { path: l.image_path, name: l.name, alt: l.garment_type && !l.name.toLowerCase().includes(l.garment_type.toLowerCase()) ? `${l.name}, ${l.garment_type.toLowerCase()}` : l.name }),
      ...sketches.rows.filter((s) => s.project_id === projectId).map((s) => s.image_path && { path: s.image_path, name: s.title, alt: `Sketch: ${s.title}` }),
    ].filter((o): o is { path: string; name: string; alt: string } => Boolean(o))
  }, [projects.rows, looks.rows, sketches.rows, projectId])
  if (!options.length) return looks.loading || sketches.loading ? null : <p className="rounded-lg bg-sunk px-4 py-3 text-sm text-ink-2">This collection has no pictures yet. Upload some above.</p>
  return (
    <section aria-labelledby="from-col"><h3 id="from-col" className="mb-2 text-sm font-semibold">From the collection</h3>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">{options.map((o) => {
        const on = chosen.some((d) => d.key === o.path)
        return <li key={o.path} className="min-w-0"><button type="button" aria-pressed={on} onClick={() => toggle(o.path, o.alt)} className={cx('relative block w-full rounded-lg border-2 p-0.5 text-left transition-[border-color,scale] duration-200 active:scale-96', on ? 'border-wine' : 'border-transparent hover:border-line-strong')}>
          <StudioImage path={o.path} alt="" className="aspect-square w-full rounded" />{on && <span className="pop-in absolute top-1.5 right-1.5 rounded-full bg-wine p-1 text-on-wine"><Check className="size-3.5" aria-hidden /></span>}<span className="block truncate px-1 py-1 text-xs font-medium">{o.name}</span></button></li>
      })}</ul>
    </section>
  )
}

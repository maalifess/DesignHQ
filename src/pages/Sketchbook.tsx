import { Camera, Copy, Download, FolderInput, Heart, Pencil, PencilRuler, Plus, SearchX, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createRow, trashRow, updateRow, useProjectMap, useRow, useRows } from '@/lib/db'
import { downloadPng } from '@/lib/download'
import { ago, plural } from '@/lib/format'
import { copyFile, loadBitmap, privateUrl, removeFiles, uploadImage } from '@/lib/images'
import { useGlide, useStagger } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Sketch, SketchFull } from '@/lib/types'
import { Button, cx, Dialog, EmptyState, ErrorState, Field, Filters, LinkButton, Menu, PageHeader, ProjectSelect, SearchInput, Select, Skeleton, StudioImage } from '@/ui'
import { docImages, readDoc, swapPaths } from './sketch/model'
import { flatten, loadFont, loadPictures, makeCanvas, toPng } from './sketch/render'
import { inflight } from './sketch/saver'

const columnsFor = (w: number) => (w < 520 ? 2 : w < 820 ? 3 : w < 1100 ? 4 : 5)
type Job = { kind: 'duplicate' | 'download'; id: string }

/** The copy gets its own files, so changing or deleting one sketch never touches the other. */
async function duplicate(row: SketchFull): Promise<void> {
  const doc = readDoc(row.document), map = new Map<string, string>()
  const wanted = [...new Set([...(row.image_path ? [row.image_path] : []), ...(doc ? docImages(doc) : [])])]
  for (const path of wanted) { const to = await copyFile(path); if (!to) { void removeFiles([...map.values()]); return } map.set(path, to) }
  const saved = await createRow('sketches', {
    title: `${row.title} copy`, project_id: row.project_id, look_id: row.look_id, garment_type: row.garment_type, notes: row.notes,
    image_path: row.image_path ? map.get(row.image_path)! : null, ...(doc && { document: swapPaths(doc, map) }),
  })
  if (saved) toast.ok('Sketch duplicated'); else void removeFiles([...map.values()])
}
async function downloadSketch(row: SketchFull): Promise<void> {
  try {
    const doc = readDoc(row.document)
    if (doc) {
      await loadFont()
      if (!(await loadPictures(doc))) throw new Error('A picture in this sketch could not be loaded. Check your connection and try again.')
      downloadPng(await toPng(flatten(doc, { scale: 2 })), row.title)
    } else {
      const url = row.image_path && await privateUrl(row.image_path)
      if (!url) throw new Error('This sketch has no picture to download yet.')
      const img = await loadBitmap(url), c = makeCanvas(img.naturalWidth, img.naturalHeight)
      c.drawImage(img, 0, 0)
      downloadPng(await toPng(c.canvas), row.title)
    }
    toast.ok('Sketch downloaded')
  } catch (e) { toast.error(e instanceof Error ? e.message : 'The sketch could not be downloaded.') }
}
/** Lists leave the strokes out, so jobs that need them load the whole sketch first. */
function RunJob({ job, done }: { job: Job; done: () => void }) {
  const [ready, setReady] = useState(false)
  const { row, loading, error } = useRow('sketches', ready ? job.id : null)
  const started = useRef(false), finish = useRef(done)
  useEffect(() => { void Promise.resolve(inflight.get(job.id)).catch(() => {}).then(() => setReady(true)) }, [job.id])
  useEffect(() => {
    if (!ready || loading || started.current) return
    started.current = true
    if (row) void (job.kind === 'duplicate' ? duplicate(row) : downloadSketch(row)).finally(() => finish.current())
    else { toast.error(error ?? 'That sketch is no longer here.'); finish.current() }
  }, [ready, loading, row, error, job.kind])
  return null
}

function Sheet({ s, order, project, busy, onJob, onMove }: { s: Sketch; order: number; project?: string; busy: boolean; onJob: (j: Job) => void; onMove: () => void }) {
  const navigate = useNavigate()
  const favourite = () => void updateRow('sketches', s.id, { favourite: !s.favourite })
  return (
    <li data-flip={s.id} style={{ '--n': Math.min(order, 11) } as CSSProperties} className={cx('group min-w-0', busy && 'animate-pulse')}>
      <div className={cx('group/page relative before:absolute before:inset-0 before:rounded-xs before:bg-white before:opacity-0 before:shadow-soft before:ring-1 before:ring-line before:transition-[opacity,rotate] before:duration-350 before:ease-out hover:before:opacity-100', order % 2 ? 'hover:before:-rotate-[1.4deg]' : 'hover:before:rotate-[1.4deg]')}>
        <div className={cx('relative transition-[translate,rotate] duration-350 ease-out group-hover/page:-translate-y-1.5', order % 2 ? 'group-hover/page:rotate-[1.1deg]' : 'group-hover/page:-rotate-[1.1deg]')}>
          <Link to={`/sketchbook/${s.id}`} aria-label={`Open ${s.title}`} className="block overflow-hidden rounded-xs bg-white shadow-lift ring-1 ring-line transition-shadow duration-350 group-hover/page:shadow-float">
            {s.image_path ? <StudioImage path={s.image_path} alt="" className="block min-h-24 w-full" /> : <span className="flex aspect-3/4 items-center justify-center text-[#a9a7b4]"><PencilRuler className="size-8" aria-hidden /></span>}
          </Link>
          <button type="button" aria-pressed={s.favourite} aria-label={`${s.favourite ? 'Remove' : 'Add'} ${s.title} ${s.favourite ? 'from' : 'to'} favourites`} title={s.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={favourite} className={cx('absolute top-1.5 right-1.5 flex size-10 items-center justify-center rounded-full bg-surface shadow-lift transition-[opacity,scale,color] duration-200 active:scale-88', s.favourite ? 'text-accent' : 'text-ink-2 [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100')}><Heart key={Number(s.favourite)} className={cx('size-4.5', s.favourite && 'pop-in fill-current')} aria-hidden /></button>
        </div>
      </div>
      <div className="mt-2 flex items-start gap-1">
        <div className="min-w-0 flex-1"><h2 className="truncate font-semibold" title={s.title}>{s.title}</h2><p className="truncate text-sm text-ink-2">{project ?? s.garment_type ?? ''}{!project && !s.garment_type && ago(s.updated_at)}</p></div>
        <Menu label={`More for ${s.title}`} className="-mt-1.5 -mr-2" items={[
          { label: 'Open', icon: Pencil, onSelect: () => navigate(`/sketchbook/${s.id}`) },
          { label: s.favourite ? 'Remove from favourites' : 'Add to favourites', icon: Heart, onSelect: favourite },
          { label: 'Move to collection', icon: FolderInput, onSelect: onMove },
          { label: 'Duplicate', icon: Copy, disabled: busy, onSelect: () => onJob({ kind: 'duplicate', id: s.id }) },
          { label: 'Download PNG', icon: Download, disabled: busy, onSelect: () => onJob({ kind: 'download', id: s.id }) },
          { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trashRow('sketches', s.id, s.title) },
        ]} />
      </div>
    </li>
  )
}
function MoveDialog({ s, onClose }: { s: Sketch; onClose: () => void }) {
  const [to, setTo] = useState(s.project_id), [busy, setBusy] = useState(false)
  const save = async () => {
    if (to === s.project_id) return onClose()
    setBusy(true)
    const ok = await updateRow('sketches', s.id, { project_id: to, look_id: null })
    setBusy(false)
    if (ok) { toast.ok('Sketch moved'); onClose() }
  }
  return <Dialog open onClose={onClose} title={`Move ${s.title}`} size="sm" onSubmit={() => void save()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Move sketch</Button></>}><Field label="Collection"><ProjectSelect value={to} onChange={setTo} /></Field></Dialog>
}

export default function Sketchbook() {
  useTitle('Sketchbook')
  const navigate = useNavigate()
  const { rows, loading, error, retry } = useRows('sketches')
  const projects = useProjectMap()
  const [query, setQuery] = useState(''), [collection, setCollection] = useState(''), [favourites, setFavourites] = useState(false)
  const [uploading, setUploading] = useState(0), [jobs, setJobs] = useState<Job[]>([]), [moving, setMoving] = useState<Sketch | null>(null), [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null), wall = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(0), [steady, setSteady] = useState(true)
  const stagger = useStagger(!loading), glide = useGlide<HTMLDivElement>()
  // A picture's height is only known once it loads, so places are measured afresh then and nothing glides from an old one.
  useEffect(() => { if (!steady) setSteady(true) }, [steady])
  useNewParam((project) => navigate(`/sketchbook/new${project ? `?project=${project}` : ''}`, { replace: true }))
  useEffect(() => {
    if (!wall.current) return
    const ro = new ResizeObserver(([e]) => setColumns(columnsFor(e.contentRect.width)))
    ro.observe(wall.current)
    return () => ro.disconnect()
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((s) => (!favourites || s.favourite) && (!collection || (collection === 'none' ? !s.project_id : s.project_id === collection))
      && (!q || [s.title, s.garment_type, s.notes, projects.get(s.project_id ?? '')?.title].some((t) => t?.toLowerCase().includes(q))))
  }, [rows, query, collection, favourites, projects])
  const inUse = useMemo(() => [...projects.values()].filter((p) => rows.some((s) => s.project_id === p.id)), [projects, rows])
  // Dealt out one column at a time, so the newest run along the top.
  const wide = columns || 4, deal = Array.from({ length: wide }, (_, c) => shown.filter((_, i) => i % wide === c))

  const addPhotos = async (files: File[]) => {
    const pictures = files.filter((f) => f.type.startsWith('image/'))
    if (!pictures.length) { if (files.length) toast.error('Choose a photo: a PNG, JPG or WebP picture.'); return }
    let added = 0
    setUploading((n) => n + pictures.length)
    for (const f of pictures) {
      const up = await uploadImage(f, 'sketches')
      if (up) {
        const row = await createRow('sketches', { title: f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) || 'Paper sketch', image_path: up.path, project_id: collection && collection !== 'none' ? collection : null, favourite: favourites })
        if (row) added++; else void removeFiles([up.path])
      }
      setUploading((n) => n - 1)
    }
    if (added) { setQuery(''); toast.ok(added === 1 ? 'Sketch added' : `${added} sketches added`) }
  }
  const run = (j: Job) => setJobs((all) => (all.some((x) => x.id === j.id) ? all : [...all, j]))
  const newHref = `/sketchbook/new${collection && collection !== 'none' ? `?project=${collection}` : ''}`
  const uploadButton = <Button icon={Camera} busy={uploading > 0} onClick={() => file.current?.click()}>{uploading ? 'Adding' : 'Add a photo'}</Button>
  const newButton = <LinkButton to={newHref} variant="primary" icon={Plus}>New sketch</LinkButton>

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); void addPhotos([...e.dataTransfer.files]) }} className={cx('rounded-xl outline-3 outline-offset-8 outline-dashed transition-[outline-color] duration-200', over ? 'outline-chalk' : 'outline-transparent')}>
      <PageHeader title="Sketchbook" description="Draw here, or photograph what you drew on paper." actions={<>{uploadButton}{newButton}</>} />
      <input ref={file} type="file" accept="image/*" multiple aria-label="Photo of a sketch" tabIndex={-1} className="sr-only" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void addPhotos(f) }} />
      {rows.length > 0 && <div className="enter mb-5 flex flex-wrap gap-2 [animation-delay:60ms] sm:mb-6"><Filters active={Boolean(collection) || favourites} search={<SearchInput label="Search sketches" value={query} onChange={setQuery} className="sm:w-72" />}>
        <Select aria-label="Collection" value={collection} onChange={(e) => setCollection(e.target.value)} className="min-w-0 flex-1 sm:max-w-60"><option value="">All collections</option>{inUse.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}<option value="none">No collection</option></Select>
        <Button icon={Heart} aria-pressed={favourites} onClick={() => setFavourites(!favourites)} className={cx('[&>svg]:transition-[fill,scale] [&>svg]:duration-300 [&>svg]:ease-spring', favourites ? 'border-wine! bg-blush! text-accent! [&>svg]:scale-115 [&>svg]:fill-current' : '[&>svg]:fill-transparent')}>Favourites</Button></Filters>
      </div>}
      <div ref={wall}>
        {loading ? <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">{[52, 68, 44, 60].map((h) => <Skeleton key={h} className={{ 52: 'h-52', 68: 'h-68', 44: 'h-44', 60: 'h-60' }[h]} />)}</div>
          : error ? <ErrorState message={error} retry={retry} />
          : !rows.length ? <EmptyState icon={PencilRuler} title="Your first sketch goes here" action={<>{newButton}{uploadButton}</>}>Start from a blank sheet or a figure, or add a photo of a drawing you already have.</EmptyState>
          : !shown.length ? <EmptyState icon={SearchX} title="No sketches match" action={<Button onClick={() => { setQuery(''); setCollection(''); setFavourites(false) }}>Show all sketches</Button>}>Try another word, collection or filter.</EmptyState>
          : <><p className="sr-only" role="status">{plural(shown.length, 'sketch', 'sketches')}</p><div ref={columns && steady ? glide : undefined} onLoadCapture={() => setSteady(false)} className="relative flex items-start gap-4 sm:gap-6">{deal.map((list, c) => <ul key={c} className={cx('min-w-0 flex-1 space-y-6 sm:space-y-8', stagger || '[&_img]:animate-none!')}>{list.map((s, i) => <Sheet key={s.id} s={s} order={i * wide + c} project={projects.get(s.project_id ?? '')?.title} busy={jobs.some((j) => j.id === s.id)} onJob={run} onMove={() => setMoving(s)} />)}</ul>)}</div></>}
      </div>
      {moving && <MoveDialog key={moving.id} s={moving} onClose={() => setMoving(null)} />}
      {jobs.map((j) => <RunJob key={j.id} job={j} done={() => setJobs((all) => all.filter((x) => x.id !== j.id))} />)}
    </div>
  )
}

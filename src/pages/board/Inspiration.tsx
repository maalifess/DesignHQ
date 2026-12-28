import { ChevronLeft, ChevronRight, ExternalLink, ImagePlus, LayoutDashboard, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { createRow, trashRow, updateRow, useRow, useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { copyFile, removeFiles, uploadImage } from '@/lib/images'
import { Pill, useGlide, useStagger } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { BoardItem, Inspiration } from '@/lib/types'
import { Button, Chip, cx, Dialog, EmptyState, ErrorState, Field, IconButton, Input, Menu, PageHeader, ProjectSelect, SearchInput, Select, Skeleton, StudioImage, Swatches } from '@/ui'
import { matches } from './dialogs'
import { around, clamp, cleanItems, FAMILIES, familyOf, make, topOf, webLink, type Family } from './model'
import { liveSession, pool } from './session'

const shape = (r: Inspiration) => clamp((r.width || 3) / (r.height || 4), 0.4, 2.5)
const nameOf = (r: Inspiration) => r.title || 'Untitled picture'
/** "red_coat-02.jpg" becomes "red coat 02"; names cameras and phones make up are dropped. */
const titleFrom = (file: File) => { const t = file.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim(); return /^(img|image|dsc|screenshot|photo|pxl|whatsapp image|download)?[\s\d().]*$|^[\da-f ]{20,}$/i.test(t) ? '' : t.slice(0, 100) }

export function InspirationWall({ switcher }: { switcher: ReactNode }) {
  useTitle('Inspiration')
  const { rows, loading, error, retry } = useRows('inspiration')
  const [q, setQ] = useState(''), [tag, setTag] = useState(''), [family, setFamily] = useState<Family | null>(null)
  const [viewing, setViewing] = useState<string | null>(null), [editing, setEditing] = useState<Inspiration | null>(null), [placing, setPlacing] = useState<Inspiration | null>(null)
  const [adding, setAdding] = useState<{ done: number; of: number } | null>(null), [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const tags = useMemo(() => { const n = new Map<string, number>(); rows.forEach((r) => r.tags.forEach((t) => n.set(t, (n.get(t) ?? 0) + 1))); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) }, [rows])
  const families = useMemo(() => new Set(rows.flatMap((r) => r.palette.map((c) => familyOf(c.hex)))), [rows])
  const shown = useMemo(() => rows.filter((r) => matches(r, q) && (!tag || r.tags.includes(tag)) && (!family || r.palette.some((c) => familyOf(c.hex) === family))), [rows, q, tag, family])
  const filtered = Boolean(q.trim() || tag || family)

  const take = async (list: File[]) => {
    const pics = list.filter((f) => f.type.startsWith('image/'))
    if (pics.length < list.length) toast.error(pics.length ? 'Some files were not pictures, so they were left out.' : 'Only pictures can be saved here. Use PNG, JPG or WebP files.')
    if (!pics.length) return
    setAdding((a) => ({ done: a?.done ?? 0, of: (a?.of ?? 0) + pics.length }))
    const saved = await pool(pics, async (f) => {
      const up = await uploadImage(f, 'inspiration')
      const row = up && await createRow('inspiration', { title: titleFrom(f), image_path: up.path, width: up.width, height: up.height, palette: up.palette, tags: tag ? [tag] : [] })
      if (up && !row) void removeFiles([up.path])
      setAdding((a) => a && { ...a, done: a.done + 1 })
      return Boolean(row)
    })
    setAdding((a) => (a && a.done >= a.of ? null : a))
    const n = saved.filter(Boolean).length
    if (n) toast.ok(`${plural(n, 'picture')} added`)
  }
  const latest = useRef(take); latest.current = take
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (document.querySelector('dialog[open]') || (e.target instanceof HTMLElement && e.target.closest('input, textarea'))) return
      const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void latest.current(f) }
    }
    document.addEventListener('paste', paste); return () => document.removeEventListener('paste', paste)
  }, [])
  const bin = (r: Inspiration) => {
    if (viewing === r.id) { const i = shown.indexOf(r); setViewing(shown[i + 1]?.id ?? shown[i - 1]?.id ?? null) }
    void trashRow('inspiration', r.id, nameOf(r))
  }
  const current = shown.find((r) => r.id === viewing) ?? rows.find((r) => r.id === viewing)
  const button = <Button variant="primary" icon={ImagePlus} busy={Boolean(adding)} onClick={() => input.current?.click()}>{adding ? `Adding ${Math.min(adding.done + 1, adding.of)} of ${adding.of}` : 'Add pictures'}</Button>
  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]) }} className={cx('min-h-[60dvh] rounded-xl outline-2 outline-offset-8 outline-dashed transition-[outline-color] duration-200', over ? 'outline-chalk' : 'outline-transparent')}>
      <PageHeader title="Inspiration" description="Pictures worth keeping. Choose several, or drop or paste them anywhere on this page." actions={button} />
      <input ref={input} type="file" accept="image/*" multiple tabIndex={-1} aria-label="Pictures to save" className="sr-only" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void take(f) }} />
      <div className="mb-3 flex flex-wrap items-center gap-2 sm:mb-4 sm:gap-3">{switcher}{rows.length > 0 && <><SearchInput value={q} onChange={setQ} label="Search inspiration" className="min-w-34 flex-1 sm:min-w-44 sm:max-w-64" />{tags.length > 0 && <Select aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)} className="min-w-34 flex-1 sm:w-44 sm:flex-none"><option value="">All tags</option>{tags.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</Select>}</>}</div>
      {rows.length > 0 && <div role="group" aria-label="Colour" className="relative isolate mb-4 flex items-center gap-1 max-sm:edges max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:py-0.5 sm:mb-6 sm:flex-wrap"><Pill on="[aria-pressed=true]" className="btn-wine -z-1 rounded-full bg-wine" />{FAMILIES.filter((f) => families.has(f.id)).map((f) => <button key={f.id} type="button" aria-pressed={family === f.id} onClick={() => setFamily(family === f.id ? null : f.id)} className={cx('group flex min-h-10 shrink-0 items-center gap-2 rounded-full px-2.5 text-sm font-medium transition-colors duration-200', family === f.id ? 'text-on-wine' : 'text-ink-2 hover:bg-sunk hover:text-ink')}><span aria-hidden className="size-4.5 rounded-full border border-ink/20 transition-[scale] duration-300 ease-spring group-hover:scale-118 group-aria-pressed:scale-118" style={{ background: f.hex }} />{f.label}</button>)}</div>}
      {loading ? <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[3, 4, 3, 5].map((h, i) => <Skeleton key={i} className={h === 3 ? 'h-52' : h === 4 ? 'h-72' : 'h-64'} />)}</div> : error ? <ErrorState message={error} retry={retry} />
        : !rows.length ? <EmptyState icon={ImagePlus} title="Save the first picture you love" action={button}>A photo from the street, a painting, a fold of cloth. Their colours are picked out for you.</EmptyState>
          : !shown.length ? <EmptyState icon={ImagePlus} title="No pictures match" action={<Button onClick={() => { setQ(''); setTag(''); setFamily(null) }}>Show everything</Button>} />
            : <><p role="status" className={cx('mb-3 text-sm text-ink-2', !filtered && 'sr-only')}>{plural(shown.length, 'picture')}</p><Wall rows={shown} onOpen={setViewing} onEdit={setEditing} onPlace={setPlacing} onBin={bin} /></>}
      {current && <Viewer row={current} at={shown.indexOf(current)} total={shown.length} step={(d) => { const i = shown.indexOf(current); const n = shown[i + d]; if (n) setViewing(n.id) }} onClose={() => setViewing(null)} onEdit={() => setEditing(current)} onPlace={() => setPlacing(current)} onBin={() => bin(current)} onTag={(t) => { setTag(t); setViewing(null) }} />}
      {editing && <EditPicture row={editing} known={tags.map(([t]) => t)} onClose={() => setEditing(null)} />}
      {placing && <AddToBoard row={placing} onClose={() => setPlacing(null)} />}
    </div>
  )
}

/** Columns filled shortest first, so newest pictures stay near the top. */
function Wall({ rows, onOpen, onEdit, onPlace, onBin }: { rows: Inspiration[]; onOpen: (id: string) => void; onEdit: (r: Inspiration) => void; onPlace: (r: Inspiration) => void; onBin: (r: Inspiration) => void }) {
  const box = useRef<HTMLDivElement>(null), [count, setCount] = useState(0)
  const stagger = useStagger(), glide = useGlide<HTMLDivElement>()
  useLayoutEffect(() => { const el = box.current!, set = () => setCount(clamp(Math.floor((el.clientWidth + 16) / 250), 2, 6)); set(); const o = new ResizeObserver(set); o.observe(el); return () => o.disconnect() }, [])
  const columns = useMemo(() => {
    const cols = Array.from({ length: count || 2 }, () => ({ tall: 0, rows: [] as { r: Inspiration; n: number }[] }))
    for (const [n, r] of rows.entries()) { const c = cols.reduce((a, b) => (b.tall < a.tall - 0.01 ? b : a)); c.rows.push({ r, n }); c.tall += 1 / shape(r) + 0.3 }
    return cols
  }, [rows, count])
  return (
    <div ref={box}><div ref={count ? glide : undefined} className="relative flex items-start gap-3 sm:gap-4">{columns.map((c, k) => <ul key={k} className={cx('min-w-0 flex-1 space-y-5', stagger || '[&_img]:animate-none!')}>{c.rows.map(({ r, n }) => { const link = webLink(r.source_url); return (
      <li key={r.id} data-flip={r.id} style={{ '--n': Math.min(n, 11) } as CSSProperties} className="min-w-0">
        <button type="button" aria-label={`Open ${nameOf(r)}`} onClick={() => onOpen(r.id)} className="lift group block w-full overflow-hidden rounded-xl bg-sunk" style={{ aspectRatio: shape(r) }}><StudioImage path={r.image_path} alt="" className="size-full transition-[scale] duration-500 ease-out group-hover:scale-103" /></button>
        <div className="mt-1.5 flex items-start gap-1"><div className="min-w-0 flex-1 pt-1">
          {r.title && <p className="truncate font-semibold">{r.title}</p>}
          <Swatches palette={r.palette.slice(0, 6)} size="sm" className="my-1" />
          {r.tags.length > 0 && <p className="line-clamp-2 text-sm break-words text-ink-2">{r.tags.join(', ')}</p>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer" className="tap inline-flex min-h-6 max-w-full items-center gap-1 text-sm text-chalk hover:underline"><ExternalLink className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{new URL(link).hostname.replace(/^www\./, '')}</span></a>}
        </div><Menu label={`Options for ${nameOf(r)}`} items={[{ label: 'Add to board', icon: LayoutDashboard, onSelect: () => onPlace(r) }, { label: 'Edit details', icon: Pencil, onSelect: () => onEdit(r) }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => onBin(r) }]} /></div>
      </li>) })}</ul>)}</div></div>
  )
}

function Viewer({ row, at, total, step, onClose, onEdit, onPlace, onBin, onTag }: { row: Inspiration; at: number; total: number; step: (d: 1 | -1) => void; onClose: () => void; onEdit: () => void; onPlace: () => void; onBin: () => void; onTag: (t: string) => void }) {
  const [way, setWay] = useState(0) // the picture comes in from the side she is moving towards
  const go = useRef(step); go.current = (d) => { setWay(d); step(d) }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || document.querySelectorAll('dialog[open]').length !== 1) return
      e.preventDefault(); go.current(e.key === 'ArrowRight' ? 1 : -1)
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  const link = webLink(row.source_url)
  return (
    <Dialog open onClose={onClose} title={nameOf(row)} size="xl" footer={<><Button variant="ghost" icon={Trash2} onClick={onBin}>Move to trash</Button><Button icon={Pencil} onClick={onEdit}>Edit details</Button><Button variant="primary" icon={LayoutDashboard} onClick={onPlace}>Add to board</Button></>}>
      <div className="relative overflow-hidden rounded-xl bg-sunk"><div key={row.id} style={{ '--from': `${way * 64}px` } as CSSProperties} className="transition-[translate,opacity] duration-350 ease-out starting:translate-x-(--from) starting:opacity-0"><StudioImage path={row.image_path} alt={nameOf(row)} size="full" fit="contain" className="h-[min(62dvh,48rem)] w-full" /></div>
        {total > 1 && at >= 0 && <><IconButton variant="secondary" icon={ChevronLeft} label="Previous picture" disabled={at <= 0} onClick={() => go.current(-1)} className="absolute top-1/2 left-2 -translate-y-1/2" /><IconButton variant="secondary" icon={ChevronRight} label="Next picture" disabled={at >= total - 1} onClick={() => go.current(1)} className="absolute top-1/2 right-2 -translate-y-1/2" /></>}</div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3"><Swatches key={row.id} palette={row.palette} className="stagger" />
        {row.tags.length > 0 && <div className="flex flex-wrap gap-1.5">{row.tags.map((t) => <button key={t} type="button" title={`Show everything tagged ${t}`} onClick={() => onTag(t)} className="min-h-8 rounded-full transition-[scale,filter] duration-200 hover:brightness-95 active:scale-95"><Chip>{t}</Chip></button>)}</div>}
        {link && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 max-w-full min-w-0 items-center gap-1.5 text-chalk underline"><ExternalLink className="size-4 shrink-0" aria-hidden /><span className="truncate">{link.replace(/^https?:\/\/(www\.)?/, '')}</span></a>}
        {total > 1 && at >= 0 && <span className="ml-auto text-sm text-ink-2 tabular-nums">{at + 1} of {total}</span>}</div>
    </Dialog>
  )
}

const readTags = (t: string) => [...new Set(t.split(',').map((x) => x.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20)
function EditPicture({ row, known, onClose }: { row: Inspiration; known: string[]; onClose: () => void }) {
  const [title, setTitle] = useState(row.title), [tags, setTags] = useState(row.tags.join(', ')), [url, setUrl] = useState(row.source_url ?? ''), [project, setProject] = useState(row.project_id)
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const have = readTags(tags), offer = known.filter((t) => !have.includes(t)).slice(0, 12)
  const save = async () => {
    const link = webLink(url)
    if (url.trim() && !link) return setError('Use a web address, like https://example.com.')
    if (busy) return
    setBusy(true); const ok = await updateRow('inspiration', row.id, { title: title.trim(), tags: have, source_url: link, project_id: project }); setBusy(false)
    if (ok) { toast.ok('Details saved'); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title="Edit details" onSubmit={() => void save()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Save details</Button></>}>
      <div className="grid gap-5 sm:grid-cols-[9rem_1fr]"><StudioImage path={row.image_path} alt={nameOf(row)} className="hidden aspect-3/4 w-full rounded-lg sm:block" />
        <div className="space-y-4"><Field label="Title" optional><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
          <div><Field label="Tags" optional hint="Separate them with commas."><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="texture, rain" /></Field>{offer.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{offer.map((t) => <button key={t} type="button" onClick={() => setTags([...have, t].join(', '))} className="min-h-8 rounded-full bg-sunk px-3 text-sm transition-[background-color,scale] duration-200 hover:bg-blush active:scale-95" aria-label={`Add tag ${t}`}>{t}</button>)}</div>}</div>
          <Field label="Where it came from" optional error={error}><Input value={url} onChange={(e) => { setUrl(e.target.value); setError(null) }} inputMode="url" placeholder="https://" /></Field>
          <Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field></div></div>
    </Dialog>
  )
}

function AddToBoard({ row, onClose }: { row: Inspiration; onClose: () => void }) {
  const { rows, loading, error, retry } = useRows('moodboards')
  const [board, setBoard] = useState<string | null>(null), [title, setTitle] = useState(''), [busy, setBusy] = useState(false)
  const target = board ?? (rows[0]?.id || 'new'), fresh = target === 'new'
  // The newest copy of the board, so nothing added on another device is lost.
  const full = useRow('moodboards', fresh ? null : target)
  const save = async () => {
    if (busy || (fresh && !title.trim())) return
    setBusy(true)
    const path = await copyFile(row.image_path)
    const w = 260, h = w / shape(row)
    let id: string | null = null, name = title.trim()
    if (path) {
      const picture = (at: { x: number; y: number }) => make('image', at, { path, w, h })
      if (fresh) id = (await createRow('moodboards', { title: name, project_id: row.project_id, palette: [], items: [{ ...picture({ x: w / 2, y: h / 2 }), z: 1 }] }))?.id ?? null
      else if (full.row) {
        const items: BoardItem[] = liveSession(target)?.now.items ?? cleanItems(full.row.items), b = around(items)
        const item = { ...picture(b ? { x: b.x + b.w + 24 + w / 2, y: b.y + h / 2 } : { x: 0, y: 0 }), z: topOf(items) + 1 }
        const live = liveSession(target)
        name = full.row.title
        if (live?.now.ready) { live.insert([item]); id = (await live.flush()) ? target : null } else id = (await updateRow('moodboards', target, { items: [...items, item] }))?.id ?? null
      }
      if (!id && path !== row.image_path) void removeFiles([path])
    }
    setBusy(false)
    if (id) { toast.ok(`Added to ${name}`); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title="Add to board" size="sm" onSubmit={() => void save()} footer={<Button type="submit" variant="primary" busy={busy} disabled={fresh ? !title.trim() : full.loading || !full.row}>{fresh ? 'Make board and add' : 'Add to board'}</Button>}>
      {loading ? <Skeleton className="h-32" /> : error ? <ErrorState message={error} retry={retry} /> : <div className="space-y-4">
        <Field label="Board"><Select value={target} onChange={(e) => setBoard(e.target.value)}>{rows.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}<option value="new">Make a new board</option></Select></Field>
        {fresh ? <Field label="Name for the new board"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field> : <p className="text-sm text-ink-2">The picture goes beside what is already there. <Link to={`/boards/${target}`} className="text-chalk underline">Open this board</Link></p>}
      </div>}
    </Dialog>
  )
}

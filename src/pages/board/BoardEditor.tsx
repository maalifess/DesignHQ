import { ArrowLeft, BringToFront, Copy, CopyPlus, Download, ImagePlus, Images, LayoutGrid, Maximize, Minus, Palette, Pencil, Pipette, Plus, Redo2, RotateCw, SendToBack, SquareDashedMousePointer, SquareStack, StickyNote, Trash2, Type, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useStore } from 'zustand'
import { restoreRow, trashRow, updateRow, useProjectMap, useRow, useRows, useTrash } from '@/lib/db'
import { plural } from '@/lib/format'
import { calm, useStagger } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { explain } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import type { BoardItem, Swatch } from '@/lib/types'
import { Button, cx, EmptyState, ErrorState, IconButton, LinkButton, Menu, ProjectSelect, Skeleton, type Icon } from '@/ui'
import { BoardDetails, ColourDialog, InspirationPicker, PictureColours, useQuickColours } from './dialogs'
import { ItemView } from './ItemView'
import { around, centre, clamp, cleanItems, fitText, guideFor, headSize, make, mergePalette, nearest, outline, reorder, snapMove, spin, tidy, tidyAngle, touches, type Box, type Guide, type Point } from './model'
import { exportBoard, loadFonts } from './pictures'
import { getClip, sessionFor, setClip, type BoardSession } from './session'

const CLIP = 'application/x-atelier-board'
interface View { x: number; y: number; k: number }
type Act =
  | { kind: 'pan'; last: Point } | { kind: 'pinch'; dist: number; mid: Point; view: View }
  | { kind: 'marquee'; from: Point; base: Set<string> }
  | { kind: 'press'; id: string; from: Point; world: Point; was: boolean; add: boolean; edit: boolean }
  | { kind: 'move'; world: Point; from: BoardItem[]; box: Box; others: Box[] }
  | { kind: 'resize'; from: BoardItem[]; box: Box; sx: number; sy: number; off: Point; others: Box[] }
  | { kind: 'rotate'; from: BoardItem[]; mid: Point; angle: number }

const size = (p: { w: number; h: number }) => ({ w: Math.max(p.w, 1), h: Math.max(p.h, 1) })
/** Turns items around the middle of the group they form. */
function turn(items: BoardItem[], deg: number, mid = centre(around(items)!)): BoardItem[] {
  return items.map((i) => { const c = centre(i), d = spin({ x: c.x - mid.x, y: c.y - mid.y }, deg); return { ...i, x: mid.x + d.x - i.w / 2, y: mid.y + d.y - i.h / 2, rotation: tidyAngle(i.rotation + deg) } })
}
function resizeOne(i: BoardItem, sx: number, sy: number, to: Point, keep: boolean, others: Box[], reach: number): { item: BoardItem; guides: Guide[] } {
  const c = centre(i), a = spin({ x: (-sx * i.w) / 2, y: (-sy * i.h) / 2 }, i.rotation), anchor = { x: c.x + a.x, y: c.y + a.y }
  const v = spin({ x: to.x - anchor.x, y: to.y - anchor.y }, -i.rotation)
  const min = i.type === 'text' ? 12 : 32, flat = i.rotation % 360 === 0
  let w: number, h: number; const guides: Guide[] = []
  const boxOf = () => ({ x: sx > 0 ? anchor.x : anchor.x - w, y: sy > 0 ? anchor.y : anchor.y - h, w, h })
  if (keep) {
    const low = min / Math.min(i.w, i.h)
    let k = Math.max(low, (v.x * sx * i.w + v.y * sy * i.h) / (i.w ** 2 + i.h ** 2))
    if (flat && reach) {
      const x = nearest([anchor.x + sx * i.w * k], others, 'x', reach), y = nearest([anchor.y + sy * i.h * k], others, 'y', reach)
      const useX = x && (!y || Math.abs(x.shift) <= Math.abs(y.shift)), k2 = useX ? k + (x.shift * sx) / i.w : y ? k + (y.shift * sy) / i.h : k
      if (k2 >= low && (x || y)) { k = k2; w = i.w * k; h = i.h * k; const hit = (useX ? x : y)!; guides.push(guideFor(useX ? 'x' : 'y', hit.at, boxOf(), hit.box)) }
    }
    w = i.w * k; h = i.h * k
  } else {
    w = Math.max(min, v.x * sx); h = Math.max(min, v.y * sy)
    if (flat && reach) {
      const x = nearest([anchor.x + sx * w], others, 'x', reach), y = nearest([anchor.y + sy * h], others, 'y', reach)
      if (x) w = Math.max(min, w + x.shift * sx)
      if (y) h = Math.max(min, h + y.shift * sy)
      if (x) guides.push(guideFor('x', x.at, boxOf(), x.box))
      if (y) guides.push(guideFor('y', y.at, boxOf(), y.box))
    }
    h = fitText({ ...i, w, h }).h
  }
  const m = spin({ x: (sx * w) / 2, y: (sy * h) / 2 }, i.rotation)
  return { item: { ...i, w, h, x: anchor.x + m.x - w / 2, y: anchor.y + m.y - h / 2 }, guides }
}

/** A copy of a deleted item that fades where it lay. */
function vanish(el: HTMLElement | null | undefined) {
  if (!el || calm()) return
  const copy = el.cloneNode(true) as HTMLElement
  for (const a of ['data-item', 'data-kind', 'data-selected', 'role', 'tabindex', 'aria-label']) copy.removeAttribute(a)
  copy.inert = true; copy.ariaHidden = 'true'
  el.parentElement!.append(copy)
  copy.firstElementChild!.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '0.88' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).onfinish = () => copy.remove()
}
const LoadTrash = () => { useTrash(); return null }
export default function BoardEditor() {
  const { id = '' } = useParams()
  return <Open key={id} id={id} />
}
function Open({ id }: { id: string }) {
  const session = useMemo(() => sessionFor(id), [id])
  const { row, loading, error, retry } = useRow('moodboards', id)
  const ready = useStore(session.store, (s) => s.ready)
  useEffect(() => session.attach(), [session])
  useEffect(() => { if (row) session.receive(row) }, [row, session])
  if (row?.deleted_at) return <EmptyState icon={Trash2} title="This board is in the trash" action={<><Button variant="primary" onClick={() => void restoreRow('moodboards', id).then(() => retry())}>Restore board</Button><LinkButton to="/boards">All boards</LinkButton></>}>Restore it to keep working on it.</EmptyState>
  if (ready) return <Editor session={session} />
  if (error) return <ErrorState message={error} retry={retry} />
  if (loading || row) return <div className="space-y-3"><Skeleton className="h-11 w-72 max-w-full" /><Skeleton className="h-[60dvh]" /></div>
  return <EmptyState icon={Images} title="This board could not be found" action={<LinkButton to="/boards">All boards</LinkButton>}>It may have been deleted for good.</EmptyState>
}

type Panel = 'inspiration' | 'colour' | 'chip' | 'picture' | 'details' | null
function Tool({ icon: I, label, onClick, disabled, wide }: { icon: Icon; label: string; onClick: () => void; disabled?: boolean; wide?: boolean }) {
  return <button type="button" title={label} disabled={disabled} onClick={onClick} className={cx('min-h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-xs font-semibold transition-[background-color,scale,opacity] duration-200 hover:bg-sunk active:scale-94 disabled:opacity-40 sm:px-2', wide ? 'hidden sm:flex' : 'flex')}><I className="size-4.5" aria-hidden />{label}</button>
}

function Editor({ session }: { session: BoardSession }) {
  const s = useStore(session.store), { items, palette, selected } = s
  const navigate = useNavigate(), project = useProjectMap().get(s.project_id ?? '')
  useRows('inspiration'); useRows('moodboards') // needed to know which files are shared before tidying them up
  useTitle(s.title || 'Mood board')
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 1 }), viewRef = useRef(view)
  const setView = useCallback((v: View) => { viewRef.current = v; setViewState(v) }, [])
  const [editing, setEditing] = useState<string | null>(null), [several, setSeveral] = useState(false), [panel, setPanel] = useState<Panel>(null)
  const [guides, setGuides] = useState<Guide[]>([]), [marquee, setMarquee] = useState<Box | null>(null), [grabbing, setGrabbing] = useState<boolean | 'carry'>(false)
  const [over, setOver] = useState(false), [exporting, setExporting] = useState(false)
  const surface = useRef<HTMLDivElement>(null), files = useRef<HTMLInputElement>(null)
  const pointers = useRef(new Map<number, Point>()), act = useRef<Act | null>(null), space = useRef(false), lastTap = useRef({ id: '', at: 0 }), nudge = useRef({ at: 0, n: 0 }), edits = useRef(0)
  const opening = Boolean(useStagger()), sheet = (id: string) => surface.current?.querySelector<HTMLElement>(`[data-item="${id}"] > *`)
  const chosen = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected])
  const one = chosen.length === 1 ? chosen[0] : null
  const quick = useQuickColours(palette, s.project_id)
  const initialPaths = useRef(items.flatMap((i) => (i.path && !i.path.startsWith('boards/') ? [i.path] : [])))
  const checkTrash = initialPaths.current.some((p) => !items.some((i) => i.path === p))

  // ── View ──────────────────────────────────────────────────────────────────
  const rect = () => surface.current!.getBoundingClientRect()
  const local = (e: { clientX: number; clientY: number }): Point => { const r = rect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const world = (p: Point): Point => { const v = viewRef.current; return { x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k } }
  const zoomAt = useCallback((p: Point, k: number) => { const v = viewRef.current, n = clamp(k, 0.08, 4); setView({ k: n, x: p.x - ((p.x - v.x) * n) / v.k, y: p.y - ((p.y - v.y) * n) / v.k }) }, [setView])
  const zoomBy = (f: number) => { const r = rect(); zoomAt({ x: r.width / 2, y: r.height / 2 }, viewRef.current.k * f) }
  const fit = useCallback((box: Box | null, most = 1) => {
    const el = surface.current; if (!el) return
    const { width, height } = el.getBoundingClientRect()
    if (!box) return setView({ x: width / 2, y: height / 2, k: 1 })
    // Leave room for the buttons along the top, and the tools along the bottom of smaller screens.
    const top = 72, bottom = matchMedia('(min-width: 1280px)').matches ? 28 : 84, side = 28
    const k = clamp(Math.min((width - side * 2) / size(box).w, (height - top - bottom) / size(box).h), 0.08, most)
    setView({ k, x: width / 2 - (box.x + box.w / 2) * k, y: top + (height - top - bottom) / 2 - (box.y + box.h / 2) * k })
  }, [setView])
  useLayoutEffect(() => { fit(around(session.now.items)); void loadFonts() }, [fit, session])
  /** After adding things, zoom out just enough if some landed out of sight. */
  const reveal = (added: BoardItem[]) => {
    const box = around(added); if (!box || !surface.current) return
    const r = rect(), a = world({ x: 0, y: 0 }), b = world({ x: r.width, y: r.height })
    if (box.x < a.x || box.y < a.y || box.x + box.w > b.x || box.y + box.h > b.y) fit(box, viewRef.current.k)
  }
  /** The middle of what she can see, or the clear space nearest to it when a size is given. */
  const middle = (w = 0, h = 0) => {
    const r = rect(), k = viewRef.current.k, p = world({ x: r.width / 2, y: r.height / 2 - 20 }), taken = session.now.items.map(outline)
    if (w) {
      const spots: { p: Point; far: number }[] = []
      for (let x = w / 2 + 16 / k; x < r.width / k - w / 2; x += 32 / k) for (let y = h / 2 + 84 / k; y < (r.height - 84) / k - h / 2; y += 32 / k) { const q = world({ x: x * k, y: y * k }); spots.push({ p: q, far: Math.hypot(q.x - p.x, q.y - p.y) }) }
      spots.push({ p, far: 0 })
      const clear = spots.sort((a, b) => a.far - b.far).find(({ p: q }) => { const b = { x: q.x - w / 2 - 8, y: q.y - h / 2 - 8, w: w + 16, h: h + 16 }; return !taken.some((t) => touches(t, b)) })
      if (clear) return clear.p
    }
    while (session.now.items.some((i) => { const c = centre(i); return Math.abs(c.x - p.x) < 6 && Math.abs(c.y - p.y) < 6 })) { p.x += 24; p.y += 24 }
    return p
  }
  useEffect(() => {
    const el = surface.current!
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('textarea')) return
      e.preventDefault()
      const u = e.deltaMode === 1 ? 16 : 1, r = el.getBoundingClientRect(), v = viewRef.current
      if (e.ctrlKey || e.metaKey) zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, v.k * Math.exp(-clamp(e.deltaY * u, -80, 80) * 0.006))
      else setView({ ...v, x: v.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * u, y: v.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * u })
    }
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel)
  }, [setView, zoomAt])

  // ── Changes ───────────────────────────────────────────────────────────────
  const apply = (fn: (i: BoardItem) => BoardItem, group: string | null = null) => session.commit((st) => ({ items: st.items.map((i) => (st.selected.has(i.id) ? fn(i) : i)) }), group)
  const add = (item: BoardItem, edit = false) => { session.insert([item]); reveal([item]); if (edit) startEdit(item.id) }
  const startEdit = (id: string) => { edits.current++; session.select([id]); setEditing(id) }
  const stopEdit = useCallback(() => setEditing((id) => {
    const i = id && session.now.items.find((x) => x.id === id)
    if (i && i.type === 'text' && !i.text?.trim()) queueMicrotask(() => { session.commit((st) => ({ items: st.items.filter((x) => x.id !== id) }), `edit-${edits.current}`); session.select([]) })
    return null
  }), [session])
  const onText = useCallback((id: string, text: string) => session.commit((st) => ({ items: st.items.map((i) => (i.id === id ? fitText({ ...i, text }, i.type === 'text' ? headSize(i) : undefined) : i)) }), `edit-${edits.current}`), [session])
  const onFocusItem = useCallback((id: string) => { if (!session.now.selected.has(id)) session.select([id]) }, [session])
  const remove = () => { if (chosen.length < 13) chosen.forEach((i) => vanish(sheet(i.id)?.parentElement)); session.commit((st) => ({ items: st.items.filter((i) => !st.selected.has(i.id)) })); session.select([]) }
  const place = async (from: string, list: BoardItem[], move: Point) => reveal(await session.paste(from, list, move))
  const duplicate = () => void place(session.id, session.now.items.filter((i) => session.now.selected.has(i.id)), { x: 24, y: 24 })
  const paste = (from: string, list: BoardItem[]) => {
    const box = around(list); if (!box) return
    const r = rect(), a = world({ x: 0, y: 0 }), b = world({ x: r.width, y: r.height }), seen = touches(box, { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y })
    const c = centre(box), m = middle()
    void place(from, list, from === session.id && seen ? { x: 24, y: 24 } : { x: m.x - c.x, y: m.y - c.y })
  }
  const copy = () => { const list = session.now.items.filter((i) => session.now.selected.has(i.id)); if (list.length) setClip(session.id, list); return list }
  const takeFiles = async (list: File[], at = middle()) => { if (list.length) reveal(await session.addFiles(list, at)) }
  const order = (dir: 1 | -1, far = false) => session.commit((st) => ({ items: reorder(st.items, st.selected, dir, far) }))
  const rotate = () => { const next = new Map(turn(chosen, 15).map((i) => [i.id, i])); apply((i) => next.get(i.id) ?? i) }
  const tidyUp = () => { const some = chosen.filter((i) => i.type === 'image').length > 1; session.commit((st) => ({ items: tidy(st.items, some ? st.selected : undefined) })); if (!some) fit(around(session.now.items)) }
  const toPalette = (more: Swatch[]) => {
    const next = mergePalette(session.now.palette, more), n = next.length - session.now.palette.length
    session.commit((st) => (n ? { palette: next } : { palette: st.palette }))
    if (n) toast.ok(`${plural(n, 'colour')} saved to the palette`); else toast.info(more.length === 1 ? 'That colour is already in the palette' : 'Those colours are already in the palette')
  }
  const toCollection = async () => {
    if (!project) return
    const next = mergePalette(project.palette, session.now.palette), n = next.length - project.palette.length
    if (!n) return toast.info(`${project.title} already has these colours`)
    if (await updateRow('projects', project.id, { palette: next })) toast.ok(`${plural(n, 'colour')} copied to ${project.title}`)
  }
  const savePng = async () => {
    setExporting(true)
    try { const missing = await exportBoard(session.now.items, session.now.title); if (missing) toast.info(`Exported. ${plural(missing, 'picture')} could not be opened and was left blank.`); else toast.ok('Board exported') }
    catch (e) { toast.error(explain(e)) } finally { setExporting(false) }
  }
  /** New chips jump out of the picture their colours came from. */
  const popOut = (chips: BoardItem[], from: Point) => { if (!calm()) chips.forEach((c, n) => { const at = centre(c); sheet(c.id)?.animate([{ opacity: 0, scale: '0.3', translate: `${from.x - at.x}px ${from.y - at.y}px` }, { opacity: 1, scale: '1', translate: '0 0' }], { duration: 480, delay: n * 45, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)', fill: 'backwards' }) }) }
  const binBoard = async () => { if (await trashRow('moodboards', session.id, session.now.title)) navigate('/boards') }

  // ── Pointer ───────────────────────────────────────────────────────────────
  const picked = () => session.now.items.filter((i) => session.now.selected.has(i.id))
  const otherBoxes = () => session.now.items.filter((i) => !session.now.selected.has(i.id)).map(outline)
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (t.closest('textarea')) return
    if (editing) stopEdit()
    const p = local(e), w = world(p), touch = e.pointerType === 'touch'
    // A first finger or the mouse always starts afresh, even if an earlier release was missed.
    if (e.isPrimary) { pointers.current.clear(); if (act.current) { session.end(); act.current = null } }
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    getSelection()?.removeAllRanges()
    pointers.current.set(e.pointerId, p); surface.current!.setPointerCapture(e.pointerId)
    if (pointers.current.size > 2) return
    if (pointers.current.size === 2) {
      session.cancel(); setGuides([]); setMarquee(null)
      const [a, b] = [...pointers.current.values()]
      act.current = { kind: 'pinch', dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: viewRef.current }
      return
    }
    if (e.button === 1 || (e.button === 0 && space.current)) { e.preventDefault(); act.current = { kind: 'pan', last: p }; setGrabbing(true); return }
    if (e.button !== 0) { act.current = null; return }
    const handle = t.closest<HTMLElement>('[data-handle]')?.dataset.handle, id = t.closest<HTMLElement>('[data-item]')?.dataset.item, add = e.shiftKey || several
    if (handle) {
      const from = picked(), box = around(from); if (!box) return
      session.begin()
      if (handle === 'rotate') { const mid = from.length === 1 ? centre(from[0]) : centre(box); act.current = { kind: 'rotate', from, mid, angle: Math.atan2(w.y - mid.y, w.x - mid.x) } }
      else {
        const [sx, sy] = handle.split(',').map(Number)
        const c = from.length === 1 ? centre(from[0]) : centre(box), b = from.length === 1 ? from[0] : box, q = spin({ x: (sx * b.w) / 2, y: (sy * b.h) / 2 }, from.length === 1 ? from[0].rotation : 0)
        act.current = { kind: 'resize', from, box, sx, sy, off: { x: w.x - c.x - q.x, y: w.y - c.y - q.y }, others: otherBoxes() }
      }
    } else if (id) {
      const was = session.now.selected.has(id)
      if (!was) session.select(add ? [...session.now.selected, id] : [id])
      act.current = { kind: 'press', id, from: p, world: w, was, add, edit: false }
    } else if (touch && !several) act.current = { kind: 'pan', last: p }
    else { const base = add ? session.now.selected : new Set<string>(); session.select(base); act.current = { kind: 'marquee', from: w, base } }
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e); pointers.current.set(e.pointerId, p)
    let a = act.current; if (!a) return
    const w = world(p), reach = e.altKey ? 0 : 6 / viewRef.current.k, v = viewRef.current
    if (a.kind === 'press') {
      if (Math.hypot(p.x - a.from.x, p.y - a.from.y) < (e.pointerType === 'touch' ? 8 : 4)) return
      const from = picked(); session.begin(); setGrabbing('carry')
      a = act.current = { kind: 'move', world: a.world, from, box: around(from)!, others: otherBoxes() }
    }
    if (a.kind === 'pan') { setView({ ...v, x: v.x + p.x - a.last.x, y: v.y + p.y - a.last.y }); a.last = p }
    else if (a.kind === 'pinch') {
      const [m, n] = [...pointers.current.values()]; if (!n) return
      const k = clamp((a.view.k * Math.hypot(m.x - n.x, m.y - n.y)) / a.dist, 0.08, 4), mid = { x: (m.x + n.x) / 2, y: (m.y + n.y) / 2 }
      setView({ k, x: mid.x - ((a.mid.x - a.view.x) * k) / a.view.k, y: mid.y - ((a.mid.y - a.view.y) * k) / a.view.k })
    } else if (a.kind === 'marquee') {
      const box = { x: Math.min(a.from.x, w.x), y: Math.min(a.from.y, w.y), w: Math.abs(w.x - a.from.x), h: Math.abs(w.y - a.from.y) }
      setMarquee(box); session.select([...a.base, ...session.now.items.filter((i) => touches(outline(i), box)).map((i) => i.id)])
    } else if (a.kind === 'move') {
      let dx = w.x - a.world.x, dy = w.y - a.world.y
      const snap = reach ? snapMove({ ...a.box, x: a.box.x + dx, y: a.box.y + dy }, a.others, reach) : { dx: 0, dy: 0, guides: [] }
      dx += snap.dx; dy += snap.dy; setGuides(snap.guides)
      session.preview(new Map(a.from.map((i) => [i.id, { ...i, x: i.x + dx, y: i.y + dy }])))
    } else if (a.kind === 'resize') {
      const to = { x: w.x - a.off.x, y: w.y - a.off.y }
      if (a.from.length === 1) {
        const i = a.from[0], r = resizeOne(i, a.sx, a.sy, to, i.type === 'image' || i.type === 'text' || e.shiftKey, a.others, reach)
        setGuides(r.guides); session.preview(new Map([[i.id, r.item]]))
      } else {
        const b = a.box, anchor = { x: a.sx > 0 ? b.x : b.x + b.w, y: a.sy > 0 ? b.y : b.y + b.h }
        const least = Math.max(...a.from.map((i) => 12 / Math.min(i.w, i.h)))
        const k = Math.max(least, ((to.x - anchor.x) * a.sx * b.w + (to.y - anchor.y) * a.sy * b.h) / (b.w ** 2 + b.h ** 2))
        session.preview(new Map(a.from.map((i) => [i.id, fitText({ ...i, w: i.w * k, h: i.h * k, x: anchor.x + (i.x - anchor.x) * k, y: anchor.y + (i.y - anchor.y) * k })])))
      }
    } else if (a.kind === 'rotate') {
      const base = a.from.length === 1 ? a.from[0].rotation : 0
      let deg = base + ((Math.atan2(w.y - a.mid.y, w.x - a.mid.x) - a.angle) * 180) / Math.PI
      if (e.shiftKey) deg = Math.round(deg / 15) * 15
      else if (reach && Math.abs(deg - Math.round(deg / 45) * 45) < 3) deg = Math.round(deg / 45) * 45
      session.preview(new Map(turn(a.from, deg - base, a.mid).map((i) => [i.id, i])))
    }
  }
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) return
    const a = act.current
    setGuides([]); setMarquee(null); setGrabbing(false)
    if (a?.kind === 'pinch') { const rest = [...pointers.current.values()][0]; act.current = rest ? { kind: 'pan', last: rest } : null; return }
    if (pointers.current.size) return
    act.current = null
    if (e.type === 'pointercancel') { session.cancel(); return }
    if (a?.kind === 'press') {
      const item = session.now.items.find((i) => i.id === a.id), now = Date.now()
      if (a.add) { if (a.was) session.select([...session.now.selected].filter((i) => i !== a.id)) }
      else {
        session.select([a.id])
        if (lastTap.current.id === a.id && now - lastTap.current.at < 450 && item) { if (item.type === 'note' || item.type === 'text') startEdit(a.id); else if (item.type === 'colour') setPanel('chip') }
        lastTap.current = { id: a.id, at: now }
      }
    } else if (a?.kind === 'pan' && e.pointerType === 'touch' && !several) {
      // A tap on empty paper clears the selection; a drag does not.
      if (tap.current && Math.hypot(tap.current.x - e.clientX, tap.current.y - e.clientY) < 8) session.select([])
    } else {
      session.end()
      // Put down: it presses onto the paper and settles.
      if (a?.kind === 'move' && !calm() && a.from.length < 25) a.from.forEach((i) => sheet(i.id)?.animate([{ scale: '1' }, { scale: '0.975', offset: 0.35 }, { scale: '1' }], { duration: 300, easing: 'ease-out' }))
    }
  }
  const tap = useRef<Point | null>(null)

  // ── Keyboard and clipboard ────────────────────────────────────────────────
  const keys = useRef({ copy, paste, takeFiles, down: (_: KeyboardEvent) => {}, addText: (_: string) => {} })
  keys.current = {
    copy, paste, takeFiles,
    addText: (text) => {
      const hex = /^#[0-9a-f]{6}$/i.exec(text.trim())
      add(hex ? make('colour', middle(120, 150), { hex: text.trim().toLowerCase(), name: '' }) : make('note', middle(200, 130), { text: text.slice(0, 2000) }))
    },
    down: (e) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), some = session.now.selected.size > 0
      const run = (f: () => void) => { e.preventDefault(); f() }
      if (mod && k === 'z') return run(() => (e.shiftKey ? session.redo() : session.undo()))
      if (mod && k === 'y') return run(() => session.redo())
      if (mod && k === 'a') return run(() => session.select(session.now.items.map((i) => i.id)))
      if (mod && k === 'd') return run(() => { if (some) duplicate() })
      if (mod || e.altKey) return
      if (k === 'escape') { if (act.current) { act.current = null; session.cancel(); setGuides([]); setMarquee(null); setGrabbing(false) } else session.select([]); return }
      if (!some) return
      if (k === 'delete' || k === 'backspace') return run(remove)
      if (k === ']') return run(() => order(1)); if (k === '[') return run(() => order(-1))
      const step = e.shiftKey ? 20 : 2, dir = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k]
      if (dir) return run(() => {
        if (Date.now() - nudge.current.at > 800) nudge.current.n++
        nudge.current.at = Date.now(); apply((i) => ({ ...i, x: i.x + dir[0], y: i.y + dir[1] }), `nudge-${nudge.current.n}`)
      })
      const only = session.now.selected.size === 1 ? session.now.items.find((i) => session.now.selected.has(i.id)) : null
      if (k === 'enter' && only && !(e.target as HTMLElement).closest('button, a')) return run(() => (only.type === 'image' ? setPanel('picture') : only.type === 'colour' ? setPanel('chip') : startEdit(only.id)))
    },
  }
  useEffect(() => {
    const busy = (t: EventTarget | null) => Boolean(document.querySelector('dialog[open]')) || (t instanceof HTMLElement && Boolean(t.closest('input, textarea, select, [contenteditable=true], [role=menu]')))
    const press = (e: KeyboardEvent) => {
      if (busy(e.target)) return
      if (e.key === ' ' && !(e.target as HTMLElement).closest?.('button, a')) { e.preventDefault(); space.current = true; setGrabbing(true); return }
      keys.current.down(e)
    }
    const release = (e: KeyboardEvent) => { if (e.key === ' ' && space.current) { space.current = false; setGrabbing(false) } }
    const blur = () => { space.current = false }
    const onCopy = (e: ClipboardEvent) => {
      if (busy(e.target) || !e.clipboardData) return
      const list = keys.current.copy(); if (!list.length) return
      e.preventDefault()
      e.clipboardData.setData(CLIP, JSON.stringify({ board: session.id, items: list }))
      e.clipboardData.setData('text/plain', list.map((i) => i.text ?? i.hex ?? '').filter(Boolean).join('\n'))
      if (e.type === 'cut') { session.commit((st) => ({ items: st.items.filter((i) => !st.selected.has(i.id)) })); session.select([]) }
    }
    const onPaste = (e: ClipboardEvent) => {
      if (busy(e.target) || !e.clipboardData) return
      const own = e.clipboardData.getData(CLIP), pics = [...e.clipboardData.files], text = e.clipboardData.getData('text/plain').trim()
      e.preventDefault()
      if (own) try { const c = JSON.parse(own) as { board: string; items: unknown }; const list = cleanItems(c.items).filter((i) => !i.path || !/^https?:/i.test(i.path)); if (list.length) return keys.current.paste(String(c.board), list) } catch { /* not ours after all */ }
      if (pics.length) return void keys.current.takeFiles(pics)
      if (text) keys.current.addText(text)
    }
    addEventListener('keydown', press); addEventListener('keyup', release); addEventListener('blur', blur)
    document.addEventListener('copy', onCopy); document.addEventListener('cut', onCopy); document.addEventListener('paste', onPaste)
    return () => { removeEventListener('keydown', press); removeEventListener('keyup', release); removeEventListener('blur', blur); document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCopy); document.removeEventListener('paste', onPaste) }
  }, [session])

  // ── Drawing ───────────────────────────────────────────────────────────────
  let dots = 28 * view.k; while (dots < 20) dots *= 2; while (dots > 44) dots /= 2
  const frame = chosen.length ? (one ? { ...one, rotation: one.rotation } : { ...around(chosen)!, rotation: 0 }) : null
  const px = (b: Box) => ({ left: b.x * view.k + view.x, top: b.y * view.k + view.y, width: b.w * view.k, height: b.h * view.k })
  const frameBox = frame && px(frame), knobBelow = frameBox ? (around(chosen)!.y * view.k + view.y < 124) : false
  const dpr = window.devicePixelRatio || 1
  const status = s.adding ? `Adding ${plural(s.adding, 'picture')}` : s.status === 'saving' ? 'Saving' : s.status === 'saved' ? 'Saved' : ''
  const pictures = items.filter((i) => i.type === 'image').length

  return (
    <div className="-mt-2 flex h-[calc(100dvh-var(--bar)-var(--dock)-1.5rem)] min-h-100 flex-col gap-2 -mb-6 sm:h-[calc(100dvh-var(--bar)-var(--dock)-2rem)] sm:gap-2.5 lg:-mb-7 lg:h-[calc(100dvh-4rem-1rem-1.25rem)] short:h-[calc(100dvh-var(--bar)-1.25rem)] short:min-h-0">
      {checkTrash && <LoadTrash />}
      <h1 className="sr-only">{s.title}</h1>
      <div className="flex min-w-0 items-center gap-1.5">
        <Link to="/boards" aria-label="All boards" title="All boards" className="-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-90"><ArrowLeft className="size-4.5" aria-hidden /></Link>
        <input aria-label="Board title" value={s.title} maxLength={120} onChange={(e) => session.setDetails({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) session.setDetails({ title: 'Untitled board' }) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="min-h-10 min-w-0 flex-1 truncate rounded-md bg-transparent px-1.5 font-display text-2xl font-bold transition-colors duration-200 hover:bg-sunk/60 focus:bg-surface" />
        <span role="status" className="shrink-0 text-sm text-ink-2"><span key={s.status} className="fade-in">{status}</span></span>
        {s.status === 'failed' && <Button size="sm" variant="danger" onClick={() => void session.flush()}>Not saved, try again</Button>}
        <ProjectSelect aria-label="Collection" className="hidden w-48 md:block" value={s.project_id} onChange={(id) => session.setDetails({ project_id: id })} />
        <span className="hidden sm:block"><Button icon={Download} busy={exporting} disabled={!items.length} onClick={() => void savePng()}>Export PNG</Button></span>
        <Menu label="Board options" items={[{ label: 'Export PNG', icon: Download, disabled: !items.length || exporting, onSelect: () => void savePng() }, { label: 'Name and collection', icon: Pencil, onSelect: () => setPanel('details') }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void binBoard() }]} />
      </div>
      {palette.length > 0 && <section aria-label="Board palette" className="enter flex min-w-0 items-center gap-3 short:hidden">
        <ul className="flex min-w-0 gap-1 overflow-x-auto py-0.5">{palette.map((c) => <li key={c.hex} className="pop-in shrink-0"><Menu label={`${c.name || 'Colour'} ${c.hex}`} className="block rounded-sm transition-[translate,scale] duration-200 ease-out hover:-translate-y-0.5 active:scale-94" trigger={<span className="block h-9 w-11 rounded-sm border border-ink/15" style={{ background: c.hex }} />} items={[{ label: 'Add as chip', icon: Plus, onSelect: () => add(make('colour', middle(120, 150), { hex: c.hex, name: c.name })) }, { label: 'Remove from palette', icon: Trash2, onSelect: () => session.commit((st) => ({ palette: st.palette.filter((x) => x.hex !== c.hex) })) }]} /></li>)}</ul>
        <Button size="sm" variant="ghost" icon={Palette} onClick={() => (project ? void toCollection() : setPanel('details'))} title={project ? `Copy these colours to ${project.title}` : 'Choose a collection to copy these colours to'}>{project ? <><span className="sm:hidden">Copy to collection</span><span className="hidden max-w-64 truncate sm:block">Copy to {project.title}</span></> : 'Choose a collection'}</Button>
      </section>}

      <div className="relative min-h-0 flex-1">
        <div ref={surface} data-surface role="application" aria-label="Board. Tab through items, move them with the arrow keys." onPointerDown={(e) => { tap.current = { x: e.clientX, y: e.clientY }; down(e) }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onDragStart={(e) => e.preventDefault()} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e) => { e.preventDefault(); setOver(false); void takeFiles([...e.dataTransfer.files], world(local(e))) }}
          className={cx('marking-paper absolute inset-0 touch-none overflow-hidden select-none overscroll-contain rounded-2xl border bg-surface transition-[border-color,outline-color] duration-200 outline-2', over ? 'border-chalk outline-chalk' : 'border-line outline-transparent', grabbing && 'cursor-grabbing [&_*]:cursor-grabbing')}
          style={{ backgroundSize: `${dots}px ${dots}px`, backgroundPosition: `${view.x - 14}px ${view.y - 14}px` }}>
          <div data-opening={opening || undefined} className="group/board absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, isolation: 'isolate' }}>
            {items.map((i) => <ItemView key={i.id} item={i} selected={selected.has(i.id)} editing={editing === i.id} carried={grabbing === 'carry' && selected.has(i.id)} sharp={Math.max(i.w, i.h) * view.k * dpr > 560} onFocus={onFocusItem} onText={onText} onDone={stopEdit} />)}
          </div>
          {chosen.length > 1 && chosen.map((i) => <div key={i.id} aria-hidden className="pointer-events-none absolute border border-chalk/70" style={{ ...px(i), rotate: `${i.rotation}deg` }} />)}
          {guides.map((g, n) => <div key={n} data-guide aria-hidden className="pointer-events-none absolute bg-chalk" style={g.axis === 'x' ? { left: g.at * view.k + view.x - 0.75, top: g.from * view.k + view.y - 8, width: 1.5, height: (g.to - g.from) * view.k + 16 } : { top: g.at * view.k + view.y - 0.75, left: g.from * view.k + view.x - 8, height: 1.5, width: (g.to - g.from) * view.k + 16 }} />)}
          {marquee && <div aria-hidden className="pointer-events-none absolute border border-chalk bg-chalk/12" style={px(marquee)} />}
          {frame && frameBox && !editing && <div className="pointer-events-none absolute" style={{ ...frameBox, rotate: `${frame.rotation}deg` }}>
            <div className="absolute -inset-1 border-2 border-chalk" />
            {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => <span key={`${sx}${sy}`} data-handle={`${sx},${sy}`} className={cx('pointer-events-auto absolute flex size-9 touch-none items-center justify-center', sx === sy ? 'cursor-nwse-resize' : 'cursor-nesw-resize')} style={{ left: sx < 0 ? -26 : `calc(100% - 10px)`, top: sy < 0 ? -26 : `calc(100% - 10px)` }}><span className="pop-in size-3.5 rounded-full border-2 border-chalk bg-surface" /></span>)}
            <span data-handle="rotate" className="pointer-events-auto absolute left-1/2 flex size-9 -translate-x-1/2 cursor-grab touch-none items-center justify-center" style={knobBelow ? { top: 'calc(100% + 14px)' } : { top: -50 }}><span className="pop-in flex size-6 items-center justify-center rounded-full bg-chalk text-surface"><RotateCw className="size-3.5" aria-hidden /></span></span>
          </div>}
        </div>

        {!items.length && !s.adding && <div className="enter pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 pb-16 text-center"><p className="font-display text-2xl font-bold">Nothing pinned yet</p><p className="mt-1.5 max-w-sm text-ink-2"><span className="touch:hidden">Drop or paste pictures anywhere on the paper, or use the tools to add notes and colours.</span><span className="hidden touch:inline">Add pictures from your phone, then notes and colours, with the tools below.</span></p></div>}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between gap-2 [&>div]:pointer-events-auto [&>div]:flex [&>div]:rounded-xl [&>div]:border [&>div]:border-line [&>div]:p-0.5 [&>div]:shadow-soft">
          <div className="glass"><IconButton icon={Undo2} label="Undo" disabled={!s.past.length} onClick={() => session.undo()} /><IconButton icon={Redo2} label="Redo" disabled={!s.future.length} onClick={() => session.redo()} /><IconButton icon={SquareDashedMousePointer} label="Select several" active={several} onClick={() => setSeveral(!several)} /></div>
          <div className="glass"><span className="hidden sm:flex"><IconButton icon={Minus} label="Zoom out" onClick={() => zoomBy(1 / 1.25)} /></span><button type="button" title="Zoom to actual size" aria-label={`Zoom is ${Math.round(view.k * 100)}%. Set to 100%`} onClick={() => zoomBy(1 / viewRef.current.k)} className="min-w-12 rounded-md text-sm font-semibold tabular-nums transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-95">{Math.round(view.k * 100)}%</button><span className="hidden sm:flex"><IconButton icon={Plus} label="Zoom in" onClick={() => zoomBy(1.25)} /></span><IconButton icon={Maximize} label="Fit board to screen" onClick={() => fit(around(items))} /></div>
        </div>
        <div role="toolbar" aria-label={chosen.length ? 'Selected items' : 'Add to the board'} className="glass absolute bottom-2 left-1/2 flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 items-center overflow-x-auto rounded-xl border border-line p-1 shadow-lift max-xl:edges xl:top-2 xl:bottom-auto xl:shadow-soft">
          <div key={chosen.length ? 'chosen' : 'add'} className="flex items-center transition-[translate,opacity] duration-250 ease-out starting:translate-y-1.5 starting:opacity-0">
            {!chosen.length ? <>
              <Tool icon={ImagePlus} label="Pictures" onClick={() => files.current?.click()} /><Tool icon={Images} label="Inspiration" onClick={() => setPanel('inspiration')} />
              <Tool icon={StickyNote} label="Note" onClick={() => add(make('note', middle(200, 130), { text: '' }), true)} /><Tool icon={Type} label="Heading" onClick={() => add(make('text', middle(170, 50), { text: 'Heading' }), true)} />
              <Tool icon={Pipette} label="Colour" onClick={() => setPanel('colour')} /><Tool icon={LayoutGrid} label="Tidy up" disabled={pictures < 2} onClick={tidyUp} />
              <Menu label="More" className="inline-flex min-h-12 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-sunk" items={[{ label: 'Paste', icon: CopyPlus, disabled: !getClip(), onSelect: () => { const c = getClip(); if (c) paste(c.board, c.items) } }, { label: 'Select all', icon: SquareDashedMousePointer, disabled: !items.length, onSelect: () => session.select(items.map((i) => i.id)) }]} />
            </> : <>
              {(one?.type === 'note' || one?.type === 'text') && <Tool icon={Pencil} label="Edit" onClick={() => startEdit(one.id)} />}
              {one?.type === 'colour' && <Tool icon={Pencil} label="Edit" onClick={() => setPanel('chip')} />}
              {one?.type === 'image' && <Tool icon={Pipette} label="Colours" onClick={() => setPanel('picture')} />}
              {chosen.filter((i) => i.type === 'image').length > 1 && <Tool icon={LayoutGrid} label="Tidy up" onClick={tidyUp} />}
              {chosen.every((i) => i.type === 'colour') && <Tool icon={Palette} label="Keep" onClick={() => toPalette(chosen.map((i) => ({ hex: i.hex!, name: i.name ?? '' })))} />}
              <Tool icon={CopyPlus} label="Duplicate" onClick={duplicate} />
              <Tool icon={BringToFront} label="Forward" onClick={() => order(1)} /><Tool icon={SendToBack} label="Back" onClick={() => order(-1)} />
              <Tool wide icon={RotateCw} label="Rotate" onClick={rotate} /><Tool icon={Trash2} label="Delete" onClick={remove} />
              <Menu label="More" className="inline-flex min-h-12 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-sunk" items={[{ label: 'Copy', icon: Copy, onSelect: () => { copy(); toast.ok('Copied. Paste it here or on another board.') } }, { label: 'Paste', icon: CopyPlus, disabled: !getClip(), onSelect: () => { const c = getClip(); if (c) paste(c.board, c.items) } }, { label: 'Rotate 15 degrees', icon: RotateCw, onSelect: rotate }, { label: 'Bring to front', icon: BringToFront, onSelect: () => order(1, true) }, { label: 'Send to back', icon: SendToBack, onSelect: () => order(-1, true) }, chosen.some((i) => i.rotation) && { label: 'Straighten', icon: RotateCw, onSelect: () => apply((i) => (i.rotation ? { ...i, rotation: 0 } : i)) }, { label: 'Select all', icon: SquareStack, onSelect: () => session.select(items.map((i) => i.id)) }, { label: 'Clear selection', icon: SquareDashedMousePointer, onSelect: () => session.select([]) }]} />
            </>}
          </div>
        </div>
      </div>
      <input ref={files} type="file" accept="image/*" multiple tabIndex={-1} aria-label="Pictures for the board" className="sr-only" onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; void takeFiles(list) }} />

      {panel === 'inspiration' && <InspirationPicker onClose={() => setPanel(null)} onPick={(rows) => { setPanel(null); void session.addInspiration(rows, middle()).then(reveal) }} />}
      {panel === 'colour' && <ColourDialog quick={quick} action="Add chip" onClose={() => setPanel(null)} onPalette={(c) => { setPanel(null); toPalette([c]) }} onUse={(c) => { setPanel(null); add(make('colour', middle(120, 150), c)) }} />}
      {panel === 'chip' && one?.type === 'colour' && <ColourDialog start={{ hex: one.hex!, name: one.name ?? '' }} quick={quick} action="Save colour" onClose={() => setPanel(null)} onUse={(c) => { setPanel(null); apply((i) => ({ ...i, ...c })) }} />}
      {panel === 'picture' && one?.type === 'image' && <PictureColours path={one.path!} onClose={() => setPanel(null)} onPalette={(c) => { setPanel(null); toPalette(c) }}
        onChips={(c) => { setPanel(null); const b = outline(one), h = 96, w = 84, per = Math.max(1, Math.floor((b.h + 10) / (h + 10))); const chips = c.map((x, n) => make('colour', { x: b.x + b.w + 16 + w / 2 + Math.floor(n / per) * (w + 10), y: b.y + h / 2 + (n % per) * (h + 10) }, { ...x, w, h })); session.insert(chips); reveal(chips); requestAnimationFrame(() => popOut(chips, centre(one))) }} />}
      {panel === 'details' && <BoardDetails heading="Name and collection" action="Save details" start={{ title: s.title, project_id: s.project_id }} onClose={() => setPanel(null)} onSave={(v) => { session.setDetails(v); setPanel(null) }} />}
    </div>
  )
}

// The drawing surface: tools, pointers, view and history. React only listens to it, so drawing never waits for a render.
import { toast } from '@/lib/toast'
import { boxOf, curveControl, hits, moved, newLayer, type Doc, type ImageItem, type Item, type Layer, type MeasureItem, type ShapeItem, type ShapeTool, type StrokeItem, type StrokeTool, type TextItem, type ToolId } from './model'
import { flatten, LayerCache, LivePath, loadFont, loadPicture, loadPictures, paint, paintGuide, paintStroke, pictureSize, toPng } from './render'

export const isStroke = (t: ToolId): t is StrokeTool => t === 'pencil' || t === 'ink' || t === 'marker' || t === 'eraser'
export const isShape = (t: ToolId): t is ShapeTool => t === 'line' || t === 'rect' || t === 'ellipse' || t === 'curve'
export interface Brush { size: number; opacity: number }
type SizedTool = StrokeTool | 'shape'
interface Prefs { brushes: Record<SizedTool, Brush>; color: string; recent: string[] }
const PREFS = 'atelier-sketch-tools'
const DEFAULTS: Prefs = { brushes: { pencil: { size: 5, opacity: 0.9 }, ink: { size: 7, opacity: 1 }, marker: { size: 46, opacity: 0.4 }, eraser: { size: 44, opacity: 1 }, shape: { size: 5, opacity: 1 } }, color: '#2a1019', recent: [] }
function readPrefs(): Prefs {
  try { const p = JSON.parse(localStorage.getItem(PREFS) ?? '') as Partial<Prefs>; return { color: p.color ?? DEFAULTS.color, recent: p.recent ?? [], brushes: { ...DEFAULTS.brushes, ...p.brushes } } } catch { return DEFAULTS }
}
type Ask = { kind: 'text'; x: number; y: number; item?: TextItem } | { kind: 'measure'; draft: MeasureItem; item?: MeasureItem }
interface Pt { x: number; y: number }
type Action =
  | { kind: 'stroke'; id: number; item: StrokeItem; live: LivePath; last: Pt; at: number; since: number }
  | { kind: 'shape'; id: number; item: ShapeItem; from: Pt }
  | { kind: 'bend'; id: number }
  | { kind: 'measure'; id: number; item: MeasureItem; from: Pt }
  | { kind: 'move'; id: number; layer: string; item: Item; from: Pt; dx: number; dy: number }
  | { kind: 'resize'; id: number; layer: string; item: ImageItem; next: ImageItem }
  | { kind: 'pan'; id: number; from: Pt; tx: number; ty: number }
  | { kind: 'pinch'; dist: number; mid: Pt; scale: number; tx: number; ty: number }

const round = (n: number) => Math.round(n * 10) / 10
const HANDLE = 12

export class Engine {
  doc: Doc
  tool: ToolId = 'pencil'
  brushes: Record<SizedTool, Brush>; color: string; recent: string[]
  mirror = false; fill = false; penSeen = false; fingerDraws = false
  layerId: string
  selection: { layer: string; item: Item } | null = null
  bend: ShapeItem | null = null
  ask: Ask | null = null
  zoom = 1
  onDoc: () => void = () => {}
  private past: Doc[] = []; private future: Doc[] = []; private group: { key: string; at: number } | null = null
  private view = { s: 1, x: 0, y: 0 }; private fitted = true
  private size = { w: 0, h: 0, dpr: 1 }
  private canvas: HTMLCanvasElement | null = null; private ctx: CanvasRenderingContext2D | null = null
  private cache: LayerCache
  private action: Action | null = null; private pointers = new Map<number, Pt & { type: string }>(); private hover: (Pt & { type: string }) | null = null
  private space = false; private frame = 0
  private version = 0; private listeners = new Set<() => void>()

  constructor(doc: Doc) {
    this.doc = doc
    this.layerId = (doc.layers.findLast((l) => !l.locked && l.visible) ?? doc.layers.at(-1)!).id
    const p = readPrefs(); this.brushes = p.brushes; this.color = p.color; this.recent = p.recent
    this.cache = this.newCache()
    void loadFont().then(() => { this.cache.clear(); this.redraw() })
    this.fetchPictures()
  }
  private newCache() { return new LayerCache(this.doc.width, this.doc.height, matchMedia('(pointer: coarse)').matches || this.doc.width * this.doc.height > 2.6e6 ? 1 : 1.5) }
  private fetchPictures() { void loadPictures(this.doc).then(() => { this.cache.clear(); this.redraw() }) }

  // ── Telling React ──
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  snapshot = () => this.version
  private emit() { this.version++; this.listeners.forEach((f) => f()) }
  set(patch: Partial<Pick<Engine, 'tool' | 'mirror' | 'fill' | 'fingerDraws' | 'layerId' | 'ask' | 'selection'>>) {
    if (patch.tool && patch.tool !== this.tool) { this.dropBend(); if (patch.tool !== 'move') this.selection = null }
    Object.assign(this, patch); this.cursor(); this.emit(); this.redraw()
  }

  // ── History ──
  get layer(): Layer { return this.doc.layers.find((l) => l.id === this.layerId) ?? this.doc.layers.at(-1)! }
  get canUndo() { return this.past.length > 0 || Boolean(this.bend) }
  get canRedo() { return this.future.length > 0 }
  get busy() { return Boolean(this.action) }
  /** Makes an edit that can be undone. Edits sharing a `key` close together (a slider, typing a name) count as one. */
  change(next: Doc, key?: string) {
    if (next === this.doc) return
    const now = Date.now(), joins = key && this.group?.key === key && now - this.group.at < 1200
    if (!joins) { this.past.push(this.doc); if (this.past.length > 300) this.past.shift() }
    this.group = key ? { key, at: now } : null
    this.future = []
    this.adopt(next)
  }
  private adopt(next: Doc) {
    const resized = next.width !== this.doc.width || next.height !== this.doc.height
    this.doc = next
    if (!next.layers.some((l) => l.id === this.layerId)) this.layerId = (next.layers.findLast((l) => !l.locked) ?? next.layers.at(-1)!).id
    if (this.selection && !next.layers.some((l) => l.id === this.selection!.layer && l.items.includes(this.selection!.item))) this.selection = null
    if (resized) { this.cache = this.newCache(); this.fit() }
    this.cache.keep(next.layers.map((l) => l.id))
    this.onDoc(); this.emit(); this.redraw()
  }
  undo = () => { if (this.busy) return; if (this.bend) { this.bend = null; this.emit(); this.redraw(); return } const d = this.past.pop(); if (d) { this.future.push(this.doc); this.group = null; this.adopt(d); this.fetchMissing() } }
  redo = () => { if (this.busy) return; const d = this.future.pop(); if (d) { this.past.push(this.doc); this.group = null; this.adopt(d); this.fetchMissing() } }
  private fetchMissing() { if (this.doc.layers.some((l) => l.items.some((i) => i.type === 'image' || i.type === 'group'))) this.fetchPictures() }

  // ── Layers ──
  editLayer(id: string, patch: Partial<Layer> | ((l: Layer) => Partial<Layer>), key?: string) {
    this.change({ ...this.doc, layers: this.doc.layers.map((l) => (l.id === id ? { ...l, ...(typeof patch === 'function' ? patch(l) : patch) } : l)) }, key)
  }
  add(item: Item, to = this.layer.id) { this.editLayer(to, (l) => ({ items: [...l.items, item] })) }
  replace(layer: string, from: Item, to: Item | null) { this.editLayer(layer, (l) => ({ items: to ? l.items.map((i) => (i === from ? to : i)) : l.items.filter((i) => i !== from) })) }
  addLayer(l = newLayer(`Layer ${this.doc.layers.length + 1}`)) {
    const at = this.doc.layers.findIndex((x) => x.id === this.layerId) + 1
    this.change({ ...this.doc, layers: this.doc.layers.toSpliced(at, 0, l) })
    this.layerId = l.id; this.emit()
  }
  moveLayer(id: string, by: 1 | -1) {
    const i = this.doc.layers.findIndex((l) => l.id === id), j = i + by
    if (i < 0 || j < 0 || j >= this.doc.layers.length) return
    this.change({ ...this.doc, layers: this.doc.layers.with(i, this.doc.layers[j]).with(j, this.doc.layers[i]) })
  }
  removeLayer(id: string) {
    const rest = this.doc.layers.filter((l) => l.id !== id)
    this.change({ ...this.doc, layers: rest.length ? rest : [newLayer('Drawing')] })
  }
  /** Joins a layer to the one below. Anything that would change how the lower layer looks is wrapped up first. */
  mergeDown(id: string) {
    const i = this.doc.layers.findIndex((l) => l.id === id)
    if (i < 1) return
    const top = this.doc.layers[i], under = this.doc.layers[i - 1]
    const wrap = (l: Layer, always: boolean): Item[] => (!l.items.length || !l.visible ? [] : always || l.opacity !== 1 ? [{ type: 'group', opacity: l.opacity, items: l.items }] : l.items)
    const erases = top.items.some((x) => x.type === 'stroke' && x.tool === 'eraser')
    const joined: Layer = { ...under, visible: true, opacity: 1, items: [...wrap(under, false), ...wrap(top, erases)] }
    this.layerId = under.id
    this.change({ ...this.doc, layers: this.doc.layers.filter((l) => l.id !== id).map((l) => (l.id === under.id ? joined : l)) })
  }
  async addPicture(path: string) {
    if (!(await loadPicture(path))) { toast.error('That picture could not be opened. Try again.'); return }
    const s = pictureSize(path)!, k = Math.min((this.doc.width * 0.7) / s.w, (this.doc.height * 0.7) / s.h), w = s.w * k, h = s.h * k
    const item: ImageItem = { type: 'image', path, x: (this.doc.width - w) / 2, y: (this.doc.height - h) / 2, w, h }, l = newLayer('Picture', [item])
    this.addLayer(l)
    this.set({ tool: 'move', selection: { layer: l.id, item } })
  }

  // ── Tool settings ──
  get sized(): SizedTool { return isStroke(this.tool) ? this.tool : 'shape' }
  get brush() { return this.brushes[this.sized] }
  setBrush(patch: Partial<Brush>) { this.brushes = { ...this.brushes, [this.sized]: { ...this.brush, ...patch } }; this.remember(); this.redraw() }
  nudgeSize(dir: 1 | -1) { const s = this.brush.size; this.setBrush({ size: Math.max(1, Math.min(200, Math.round(s + dir * Math.max(1, s * 0.15)))) }) }
  setColor(c: string) {
    this.color = c
    const s = this.selection
    if (s && 'color' in s.item && s.item.color !== c) { const next = { ...s.item, color: c } as Item; this.editLayer(s.layer, (l) => ({ items: l.items.map((i) => (i === s.item ? next : i)) }), 'recolour'); this.selection = { layer: s.layer, item: next } }
    this.remember(); this.redraw()
  }
  private used(c: string) { if (this.recent[0] !== c) { this.recent = [c, ...this.recent.filter((x) => x !== c)].slice(0, 10); this.remember() } }
  private remember() { try { localStorage.setItem(PREFS, JSON.stringify({ brushes: this.brushes, color: this.color, recent: this.recent })) } catch { /* private browsing */ } this.emit() }

  // ── View ──
  fit = () => {
    const { w, h } = this.size, m = w < 700 ? 10 : 28
    if (!w || !h) return
    const s = Math.max(0.05, Math.min((w - m * 2) / this.doc.width, (h - m * 2) / this.doc.height))
    this.view = { s, x: (w - this.doc.width * s) / 2, y: (h - this.doc.height * s) / 2 }
    this.fitted = true; this.zoom = s; this.emit(); this.redraw()
  }
  zoomBy(f: number, at: Pt = { x: this.size.w / 2, y: this.size.h / 2 }) {
    const v = this.view, s = Math.max(0.1, Math.min(8, v.s * f))
    this.setView(s, at.x - ((at.x - v.x) / v.s) * s, at.y - ((at.y - v.y) / v.s) * s)
  }
  private setView(s: number, x: number, y: number) {
    const keep = 70, { w, h } = this.size
    this.view = { s, x: Math.max(keep - this.doc.width * s, Math.min(w - keep, x)), y: Math.max(keep - this.doc.height * s, Math.min(h - keep, y)) }
    this.fitted = false
    if (this.zoom !== s) { this.zoom = s; this.emit() }
    this.redraw()
  }
  private toDoc(p: Pt): Pt { return { x: (p.x - this.view.x) / this.view.s, y: (p.y - this.view.y) / this.view.s } }

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d')
    const measure = () => {
      const r = canvas.parentElement!.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2.5)
      const from = this.size
      this.size = { w: r.width, h: r.height, dpr }
      canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr))
      if (this.fitted || !from.w) this.fit(); else this.setView(this.view.s, this.view.x + (r.width - from.w) / 2, this.view.y + (r.height - from.h) / 2)
      this.draw()
    }
    const ro = new ResizeObserver(measure)
    ro.observe(canvas.parentElement!)
    let mode: 'pan' | 'zoom' = 'pan', lastWheel = 0
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (this.action) return
      const now = Date.now()
      // A mouse wheel zooms; two fingers on a trackpad move the page and pinching (which arrives as ctrl) zooms.
      if (now - lastWheel > 250) mode = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 80 && !e.shiftKey) ? 'zoom' : 'pan'
      lastWheel = now
      const unit = e.deltaMode === 1 ? 33 : 1
      if (e.ctrlKey || e.metaKey) this.zoomBy(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.01), this.at(e))
      else if (mode === 'zoom') this.zoomBy(Math.exp(-Math.max(-150, Math.min(150, e.deltaY * unit)) * 0.0016), this.at(e))
      else this.setView(this.view.s, this.view.x - e.deltaX * unit, this.view.y - e.deltaY * unit)
    }
    const on: [string, (e: never) => void][] = [['pointerdown', this.down], ['pointermove', this.move], ['pointerup', this.up], ['pointercancel', this.up], ['pointerleave', this.leave], ['wheel', wheel], ['contextmenu', (e: Event) => e.preventDefault()], ['dblclick', this.double], ['touchstart', (e: Event) => e.preventDefault()]]
    on.forEach(([n, f]) => canvas.addEventListener(n, f as EventListener, { passive: false }))
    this.cursor()
    return () => { ro.disconnect(); on.forEach(([n, f]) => canvas.removeEventListener(n, f as EventListener)); cancelAnimationFrame(this.frame); this.frame = 0; if (this.action?.kind === 'stroke' || this.action?.kind === 'shape') this.finish(); this.action = null; this.pointers.clear(); this.dropBend(); this.canvas = this.ctx = null }
  }
  hold(space: boolean) { if (this.space !== space) { this.space = space; this.cursor() } }
  private cursor() { if (this.canvas) this.canvas.style.cursor = this.action?.kind === 'pan' ? 'grabbing' : this.space ? 'grab' : this.tool === 'move' ? 'default' : this.tool === 'text' ? 'text' : isStroke(this.tool) ? 'none' : 'crosshair' }

  // ── Pointers ──
  private at(e: MouseEvent): Pt { const r = this.canvas!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  private down = (e: PointerEvent) => {
    const at = this.at(e)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    if (e.pointerType === 'pen' && !this.penSeen) { this.penSeen = true; this.emit() }
    if (e.pointerType === 'touch') {
      // A palm while the pen is working.
      if (this.action && 'id' in this.action && this.pointers.get(this.action.id)?.type === 'pen') return
      this.pointers.set(e.pointerId, { ...at, type: 'touch' })
      const touches = [...this.pointers.values()].filter((p) => p.type === 'touch')
      if (touches.length === 2) { this.startPinch(touches); return }
      if (touches.length > 2) return
      if (this.penSeen && !this.fingerDraws && this.tool !== 'move') return
    } else if (this.action) {
      // A pen wins over a palm or fingers that landed first.
      if (e.pointerType !== 'pen' || ('id' in this.action && this.pointers.get(this.action.id)?.type !== 'touch')) return
      this.pointers.clear(); this.action = null
    }
    this.pointers.set(e.pointerId, { ...at, type: e.pointerType })
    try { this.canvas!.setPointerCapture(e.pointerId) } catch { /* the pointer already left */ }
    if (e.button === 2) return
    if (e.button === 1 || this.space) { this.startPan(e.pointerId, at); return }
    this.begin(e, at)
  }
  private startPan(id: number, at: Pt) { this.action = { kind: 'pan', id, from: at, tx: this.view.x, ty: this.view.y }; this.cursor() }
  private startPinch([a, b]: Pt[]) {
    // A second finger just after the first means "move the paper", so the mark the first one made goes. A real stroke stays.
    if (this.action?.kind === 'stroke' && performance.now() - this.action.since > 350) this.finish()
    this.action = { kind: 'pinch', dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, scale: this.view.s, tx: this.view.x, ty: this.view.y }
    this.redraw()
  }
  private usable(): boolean {
    const l = this.layer
    if (l.visible && !l.locked) return true
    toast.info(`"${l.name}" is ${l.locked ? 'locked' : 'hidden'}`, l.locked ? { label: 'Unlock', run: () => this.editLayer(l.id, { locked: false }) } : { label: 'Show', run: () => this.editLayer(l.id, { visible: true }) })
    return false
  }
  private pressure(e: PointerEvent, prev?: { p: number; speed: number }): number {
    if (e.pointerType === 'pen' || (e.pressure > 0 && e.pressure !== 0.5 && e.pointerType === 'touch' && e.pressure < 1)) { const p = Math.max(0.02, e.pressure); return prev ? prev.p + (p - prev.p) * 0.6 : p }
    if (this.tool !== 'ink') return 0.5
    // No pressure to read, so ink thins as the hand speeds up.
    const p = prev ? Math.max(0.2, 0.62 - prev.speed * 0.16) : 0.35
    return prev ? prev.p + (p - prev.p) * 0.25 : p
  }
  private begin(e: PointerEvent, at: Pt) {
    const p = this.toDoc(at), id = e.pointerId, tool: ToolId = e.pointerType === 'pen' && e.buttons & 32 ? 'eraser' : this.tool
    if (tool === 'move') { this.beginMove(id, at, p); return }
    if (this.bend) { this.action = { kind: 'bend', id }; this.bendTo(p); return }
    if (!this.usable()) return
    const axis = this.mirror ? this.doc.width / 2 : undefined, x = round(p.x), y = round(p.y)
    if (isStroke(tool)) {
      const b = this.brushes[tool], item: StrokeItem = { type: 'stroke', tool, color: this.color, size: b.size, opacity: tool === 'eraser' ? 1 : b.opacity, ...(axis !== undefined && { mirror: axis }), pts: [x, y, Math.round(this.pressure(e) * 100) / 100] }
      this.action = { kind: 'stroke', id, item, live: new LivePath(item, axis), last: p, at: e.timeStamp, since: performance.now() }
    } else if (isShape(tool)) {
      const b = this.brushes.shape
      this.action = { kind: 'shape', id, from: p, item: { type: 'shape', shape: tool, color: this.color, size: b.size, opacity: b.opacity, ...(this.fill && (tool === 'rect' || tool === 'ellipse') && { fill: true }), ...(axis !== undefined && { mirror: axis }), x1: x, y1: y, x2: x, y2: y } }
    } else if (tool === 'measure') this.action = { kind: 'measure', id, from: p, item: { type: 'measure', label: '', color: this.color, x1: x, y1: y, x2: x, y2: y } }
    else { const hit = this.pick(p, (i) => i.type === 'text'); this.set({ ask: hit ? { kind: 'text', x: 0, y: 0, item: hit.item as TextItem } : { kind: 'text', x, y }, selection: hit }) }
    this.redraw()
  }
  private pick(p: Pt, want: (i: Item) => boolean = () => true) {
    for (const l of this.doc.layers.toReversed()) if (l.visible && !l.locked) { const item = l.items.findLast((i) => want(i) && hits(i, p.x, p.y, 8 / this.view.s)); if (item) return { layer: l.id, item } }
    return null
  }
  private beginMove(id: number, at: Pt, p: Pt) {
    const s = this.selection
    if (s?.item.type === 'image') { const b = boxOf(s.item); if (Math.hypot(p.x - b[2], p.y - b[3]) < (HANDLE + 10) / this.view.s) { this.action = { kind: 'resize', id, layer: s.layer, item: s.item, next: s.item }; return } }
    const hit = this.pick(p)
    this.selection = hit
    if (hit) { this.layerId = hit.layer; this.action = { kind: 'move', id, ...hit, from: p, dx: 0, dy: 0 } } else this.startPan(id, at)
    this.emit(); this.redraw()
  }
  private double = (e: MouseEvent) => { const hit = this.pick(this.toDoc(this.at(e))); if (this.tool === 'move' && hit) { this.selection = hit; this.editSelection() } }
  private bendTo(p: Pt) { const b = this.bend!; this.bend = { ...b, cx: round(2 * p.x - (b.x1 + b.x2) / 2), cy: round(2 * p.y - (b.y1 + b.y2) / 2) }; this.redraw() }
  /** Keeps a curve that was still being bent. */
  dropBend = () => { const b = this.bend; if (b) { this.bend = null; this.add(b) } }

  private move = (e: PointerEvent) => {
    const at = this.at(e), known = this.pointers.get(e.pointerId)
    if (known) { known.x = at.x; known.y = at.y }
    this.hover = { ...at, type: e.pointerType }
    const a = this.action
    if (!a) { if (this.bend && e.pointerType !== 'touch') this.bendTo(this.toDoc(at)); else if (isStroke(this.tool) || this.bend) this.redraw(); return }
    if (a.kind === 'pinch') {
      const [p, q] = [...this.pointers.values()]
      if (!p || !q) return
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, s = Math.max(0.1, Math.min(8, (a.scale * Math.hypot(p.x - q.x, p.y - q.y)) / a.dist))
      this.setView(s, mid.x - ((a.mid.x - a.tx) / a.scale) * s, mid.y - ((a.mid.y - a.ty) / a.scale) * s)
      return
    }
    if (a.id !== e.pointerId) return
    const p = this.toDoc(at)
    switch (a.kind) {
      case 'stroke': { const all = e.getCoalescedEvents?.() ?? []; for (const c of all.length ? all : [e]) this.extend(a, c, 0.6); break }
      case 'shape': case 'measure': this.shapeTo(a, p, e.shiftKey); break
      case 'bend': this.bendTo(p); break
      case 'move': a.dx = p.x - a.from.x; a.dy = p.y - a.from.y; break
      case 'resize': { const i = a.item, k = Math.max(24 / Math.min(i.w, i.h), ((p.x - i.x) * i.w + (p.y - i.y) * i.h) / (i.w * i.w + i.h * i.h)); a.next = { ...i, w: i.w * k, h: i.h * k }; break }
      case 'pan': this.setView(this.view.s, a.tx + at.x - a.from.x, a.ty + at.y - a.from.y); break
    }
    this.redraw()
  }
  /** Adds a point, easing towards the pointer so hand tremor doesn't show. */
  private extend(a: Extract<Action, { kind: 'stroke' }>, e: PointerEvent, ease: number) {
    const to = this.toDoc(this.at(e)), pts = a.item.pts, n = pts.length, step = 0.8 / this.view.s
    const x = a.last.x + (to.x - a.last.x) * ease, y = a.last.y + (to.y - a.last.y) * ease, d = Math.hypot(x - pts[n - 3], y - pts[n - 2])
    if (d < step && ease < 1) { a.last = { x, y }; return }
    if (d < 0.05) return
    const speed = (d * this.view.s) / Math.max(1, e.timeStamp - a.at)
    pts.push(round(x), round(y), Math.round(this.pressure(e, { p: pts[n - 1], speed }) * 100) / 100)
    a.last = { x, y }; a.at = e.timeStamp
  }
  private shapeTo(a: Extract<Action, { kind: 'shape' | 'measure' }>, p: Pt, even: boolean) {
    let { x, y } = p
    if (even) {
      const dx = x - a.from.x, dy = y - a.from.y
      if (a.kind === 'shape' && (a.item.shape === 'rect' || a.item.shape === 'ellipse')) { const s = Math.max(Math.abs(dx), Math.abs(dy)); x = a.from.x + s * (Math.sign(dx) || 1); y = a.from.y + s * (Math.sign(dy) || 1) }
      else { const t = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12), l = Math.hypot(dx, dy); x = a.from.x + Math.cos(t) * l; y = a.from.y + Math.sin(t) * l }
    }
    a.item.x2 = round(x); a.item.y2 = round(y)
  }
  private up = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
    const a = this.action
    if (!a) return
    if (a.kind === 'pinch') { if (this.pointers.size < 2) this.action = null; return }
    if (a.id !== e.pointerId) return
    if (a.kind === 'stroke' && e.type === 'pointerup') this.extend(a, e, 1)
    this.finish()
  }
  private leave = () => { this.hover = null; this.redraw() }
  private finish() {
    const a = this.action
    this.action = null
    this.cursor()
    if (a?.kind === 'stroke') { if (a.item.tool !== 'eraser') this.used(a.item.color); this.add(a.item) }
    else if (a?.kind === 'shape') {
      if (Math.hypot(a.item.x2 - a.item.x1, a.item.y2 - a.item.y1) > 3) { this.used(a.item.color); if (a.item.shape === 'curve') { this.bend = a.item; this.emit() } else this.add(a.item) }
    } else if (a?.kind === 'bend') this.dropBend()
    else if (a?.kind === 'measure') { if (Math.hypot(a.item.x2 - a.item.x1, a.item.y2 - a.item.y1) > 10) this.set({ ask: { kind: 'measure', draft: a.item } }) }
    else if (a?.kind === 'move') { if (Math.hypot(a.dx, a.dy) * this.view.s > 3) { const next = moved(a.item, round(a.dx), round(a.dy)); this.selection = null; this.replace(a.layer, a.item, next); this.set({ selection: { layer: a.layer, item: next } }) } }
    else if (a?.kind === 'resize' && a.next !== a.item) { this.replace(a.layer, a.item, a.next); this.set({ selection: { layer: a.layer, item: a.next } }) }
    this.redraw()
  }

  // ── Selection ──
  editSelection() {
    const i = this.selection?.item
    if (i?.type === 'text') this.set({ ask: { kind: 'text', x: i.x, y: i.y, item: i } })
    if (i?.type === 'measure') this.set({ ask: { kind: 'measure', draft: i, item: i } })
  }
  answerText(text: string, size: number) {
    const a = this.ask
    if (a?.kind !== 'text') return
    const s = this.selection
    this.ask = null
    if (a.item && s) { const next: TextItem = { ...a.item, text, size }; this.replace(s.layer, a.item, next); this.set({ selection: { layer: s.layer, item: next } }) } else this.add({ type: 'text', text, size, color: this.color, x: a.x, y: round(a.y - size * 0.6) })
    this.emit()
  }
  answerMeasure(label: string) {
    const a = this.ask
    if (a?.kind !== 'measure') return
    const s = this.selection
    this.ask = null
    if (a.item && s) { const next = { ...a.item, label }; this.replace(s.layer, a.item, next); this.set({ selection: { layer: s.layer, item: next } }) } else this.add({ ...a.draft, label })
    this.emit()
  }
  deleteSelection() { const s = this.selection; if (s) { this.selection = null; this.replace(s.layer, s.item, null) } }
  duplicateSelection() { const s = this.selection; if (s) { const c = moved(s.item, 30, 30); this.add(c, s.layer); this.set({ selection: { layer: s.layer, item: c } }) } }
  nudgeSelection(dx: number, dy: number) { const s = this.selection; if (s) { const n = moved(s.item, dx, dy); this.editLayer(s.layer, (l) => ({ items: l.items.map((i) => (i === s.item ? n : i)) }), 'nudge'); this.set({ selection: { layer: s.layer, item: n } }) } }
  escape() { if (this.bend) this.dropBend(); else if (this.selection) this.set({ selection: null }) }

  // ── Drawing ──
  redraw = () => { if (this.canvas) this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.draw() }) }
  private draw() {
    const c = this.ctx, d = this.doc, a = this.action
    if (!c || !this.canvas) return
    const { dpr } = this.size, { s, x, y } = this.view, k = s * dpr
    const toDoc = () => c.setTransform(k, 0, 0, k, x * dpr, y * dpr)
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    toDoc()
    c.save(); c.shadowColor = 'rgb(42 16 25 / 0.28)'; c.shadowBlur = 24 * dpr; c.shadowOffsetY = 8 * dpr; c.fillStyle = d.background; c.fillRect(0, 0, d.width, d.height); c.restore()
    c.save(); c.beginPath(); c.rect(0, 0, d.width, d.height); c.clip()
    c.imageSmoothingQuality = 'medium'
    if (d.guide && d.guideVisible) paintGuide(c, d)
    for (const l of d.layers) {
      if (!l.visible) continue
      const lifted = (a?.kind === 'move' || a?.kind === 'resize') && a.layer === l.id && (a.kind === 'resize' || a.dx || a.dy) ? a : null
      let canvas = this.cache.get(lifted ? this.without(l, lifted.item) : l)
      const here = l.id === this.layer.id
      if (here && a?.kind === 'stroke' && a.item.tool === 'eraser') canvas = this.erased(canvas, a.live.path(a.item.pts))
      c.globalAlpha = l.opacity; c.drawImage(canvas, 0, 0, d.width, d.height); c.globalAlpha = 1
      if (lifted?.kind === 'move') { c.save(); c.translate(lifted.dx, lifted.dy); paint(c, lifted.item, l.opacity); c.restore() } else if (lifted?.kind === 'resize') paint(c, lifted.next, l.opacity)
      if (!here) continue
      if (a?.kind === 'stroke' && a.item.tool !== 'eraser') paintStroke(c, a.item, a.live.path(a.item.pts), l.opacity)
      else if (a?.kind === 'shape' || a?.kind === 'measure') paint(c, { ...a.item }, l.opacity)
      if (this.bend) paint(c, this.bend, l.opacity)
      if (this.ask?.kind === 'measure' && !this.ask.item) paint(c, this.ask.draft, l.opacity)
    }
    c.restore()
    this.drawMarks(c, 1 / s)
  }
  private held: { from: Item[]; item: Item; items: Item[] } | null = null
  private without(l: Layer, item: Item): Layer {
    if (this.held?.from !== l.items || this.held.item !== item) this.held = { from: l.items, item, items: l.items.filter((i) => i !== item) }
    return { ...l, items: this.held.items }
  }
  private work: CanvasRenderingContext2D | null = null
  private erased(layer: HTMLCanvasElement, path: Path2D) {
    if (!this.work || this.work.canvas.width !== layer.width || this.work.canvas.height !== layer.height) { const c = document.createElement('canvas'); c.width = layer.width; c.height = layer.height; this.work = c.getContext('2d')! }
    const w = this.work, k = this.cache.k
    w.setTransform(1, 0, 0, 1, 0, 0); w.globalCompositeOperation = 'copy'; w.drawImage(layer, 0, 0)
    w.globalCompositeOperation = 'destination-out'; w.setTransform(k, 0, 0, k, 0, 0); w.fillStyle = '#000'; w.fill(path)
    return w.canvas
  }
  /** Things drawn over the paper that aren't part of the sketch. `px` is one screen pixel. */
  private drawMarks(c: CanvasRenderingContext2D, px: number) {
    if (this.mirror) { c.save(); c.strokeStyle = '#2f5f8f'; c.lineWidth = 1.2 * px; c.setLineDash([7 * px, 6 * px]); c.beginPath(); c.moveTo(this.doc.width / 2, 0); c.lineTo(this.doc.width / 2, this.doc.height); c.stroke(); c.restore() }
    const a = this.action, sel = this.selection
    if (sel) {
      const item = a?.kind === 'resize' ? a.next : sel.item, b = boxOf(item), dx = a?.kind === 'move' ? a.dx : 0, dy = a?.kind === 'move' ? a.dy : 0, m = item.type === 'image' ? 0 : 6 * px
      c.save(); c.translate(dx, dy); c.strokeStyle = '#2f5f8f'; c.lineWidth = 1.6 * px; c.setLineDash([6 * px, 4 * px]); c.strokeRect(b[0] - m, b[1] - m, b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m)
      if (item.type === 'image') { c.setLineDash([]); c.fillStyle = '#fff'; c.beginPath(); c.arc(b[2], b[3], (HANDLE / 2 + 2) * px, 0, 7); c.fill(); c.stroke() }
      c.restore()
    }
    if (this.bend) { const [cx, cy] = curveControl(this.bend), b = this.bend; c.save(); c.fillStyle = '#fff'; c.strokeStyle = '#2f5f8f'; c.lineWidth = 1.6 * px; c.beginPath(); c.arc((b.x1 + b.x2) / 4 + cx / 2, (b.y1 + b.y2) / 4 + cy / 2, 7 * px, 0, 7); c.fill(); c.stroke(); c.restore() }
    if (this.hover && this.hover.type !== 'touch' && isStroke(this.tool) && !this.space && a?.kind !== 'pan') {
      const p = this.toDoc(this.hover), r = Math.max(1.5 * px, this.brush.size / 2)
      c.save(); c.lineWidth = 1 * px; c.strokeStyle = 'rgb(255 255 255 / 0.9)'; c.beginPath(); c.arc(p.x, p.y, r + px, 0, 7); c.stroke(); c.strokeStyle = 'rgb(42 16 25 / 0.75)'; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.stroke(); c.restore()
    }
  }
  thumb(l: Layer, into: HTMLCanvasElement) { const c = into.getContext('2d'); if (!c) return; c.clearRect(0, 0, into.width, into.height); c.imageSmoothingQuality = 'high'; c.drawImage(this.cache.get(l), 0, 0, into.width, into.height) }
  /** The flat picture shown in the sketchbook, or null when a placed picture can't be loaded (better to keep the old one). */
  render = async (): Promise<Blob | null> => {
    await loadFont()
    if (!(await loadPictures(this.doc))) return null
    return toPng(flatten(this.doc, { cache: this.cache }))
  }
}

// Turns a sketch into pixels. The editor, the saved picture and exports all go through here, so they always match.
import { loadBitmap, privateUrl } from '@/lib/images'
import { GUIDES } from './guides'
import { curveControl, docImages, lineHeight, textFont, textWidth, type Doc, type GroupItem, type Item, type Layer, type MeasureItem, type ShapeItem, type StrokeItem, type StrokeTool } from './model'

type Ctx = CanvasRenderingContext2D
export function makeCanvas(w: number, h: number): Ctx {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('This device has run out of room for drawing layers. Close other tabs and try again.')
  return ctx
}

// ── Strokes ─────────────────────────────────────────────────────────────────
// A stroke is one filled path. Every piece winds the same way, so overlaps never cancel out and a see-through marker
// stays even where it crosses itself.
const width = (tool: StrokeTool, p: number) => (tool === 'pencil' ? 0.55 + 0.9 * p : tool === 'ink' ? 0.2 + 1.6 * p : 1)
const dot = (path: Path2D, x: number, y: number, r: number) => { path.moveTo(x + r, y); path.arc(x, y, r, 0, Math.PI * 2, true) }
function tri(path: Path2D, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) [bx, by, cx, cy] = [cx, cy, bx, by]
  path.moveTo(ax, ay); path.lineTo(bx, by); path.lineTo(cx, cy); path.closePath()
}
type Nib = Pick<StrokeItem, 'tool' | 'size'>
/** Adds the pieces between points `from` and `to`. `flip` mirrors them across that x. */
function addPieces(path: Path2D, pts: number[], nib: Nib, from: number, to: number, flip?: number) {
  const last = pts.length / 3 - 1
  const X = (i: number) => (flip === undefined ? pts[i * 3] : 2 * flip - pts[i * 3]), Y = (i: number) => pts[i * 3 + 1]
  const R = (i: number) => Math.max(0.3, (nib.size / 2) * width(nib.tool, pts[i * 3 + 2]))
  for (let i = from; i <= to; i++) {
    // Each piece runs midpoint to midpoint and bends towards the real point between them.
    const sx = i === 1 ? X(0) : (X(i - 1) + X(i)) / 2, sy = i === 1 ? Y(0) : (Y(i - 1) + Y(i)) / 2, sr = i === 1 ? R(0) : (R(i - 1) + R(i)) / 2
    const end = i === last, ex = end ? X(i) : (X(i) + X(i + 1)) / 2, ey = end ? Y(i) : (Y(i) + Y(i + 1)) / 2, er = end ? R(i) : (R(i) + R(i + 1)) / 2
    const len = Math.hypot(X(i) - sx, Y(i) - sy) + Math.hypot(ex - X(i), ey - Y(i))
    const steps = end ? 1 : Math.max(1, Math.min(14, Math.ceil(len / 3)))
    let px = sx, py = sy, pr = sr, pa: number | null = null
    if (i > 1) dot(path, sx, sy, sr)
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t
      const x = end ? ex : u * u * sx + 2 * u * t * X(i) + t * t * ex, y = end ? ey : u * u * sy + 2 * u * t * Y(i) + t * t * ey, rr = sr + (er - sr) * t
      const dx = x - px, dy = y - py, d = Math.hypot(dx, dy)
      if (d < 0.01) continue
      const nx = -dy / d, ny = dx / d, a = Math.atan2(dy, dx)
      path.moveTo(px + nx * pr, py + ny * pr); path.lineTo(x + nx * rr, y + ny * rr); path.lineTo(x - nx * rr, y - ny * rr); path.lineTo(px - nx * pr, py - ny * pr); path.closePath()
      if (pa !== null) {
        const bend = Math.abs(Math.atan2(Math.sin(a - pa), Math.cos(a - pa)))
        if (bend > 0.4) dot(path, px, py, pr)
        else if (bend > 0.02) for (const side of [1, -1]) tri(path, px, py, px - Math.sin(pa) * pr * side, py + Math.cos(pa) * pr * side, px + nx * pr * side, py + ny * pr * side)
      }
      px = x; py = y; pr = rr; pa = a
    }
  }
}
/** Builds a stroke's path as points arrive, without redoing the finished part. */
export class LivePath {
  private done = new Path2D(); private upTo = 0
  private nib: Nib; private flips: (number | undefined)[]
  constructor(nib: Nib, mirror?: number) { this.nib = nib; this.flips = mirror === undefined ? [undefined] : [undefined, mirror] }
  path(pts: number[]): Path2D {
    const last = pts.length / 3 - 1
    if (!this.upTo) { for (const f of this.flips) dot(this.done, f === undefined ? pts[0] : 2 * f - pts[0], pts[1], Math.max(0.3, (this.nib.size / 2) * width(this.nib.tool, pts[2]))); this.upTo = 1 }
    if (last < 1) return this.done
    if (last > this.upTo) { for (const f of this.flips) addPieces(this.done, pts, this.nib, this.upTo, last - 1, f); this.upTo = last }
    const out = new Path2D(this.done)
    for (const f of this.flips) { addPieces(out, pts, this.nib, last, last, f); dot(out, f === undefined ? pts[last * 3] : 2 * f - pts[last * 3], pts[last * 3 + 1], Math.max(0.3, (this.nib.size / 2) * width(this.nib.tool, pts[last * 3 + 2]))) }
    return out
  }
}
const paths = new WeakMap<StrokeItem, Path2D>()
const strokePath = (i: StrokeItem) => { let p = paths.get(i); if (!p) paths.set(i, p = new LivePath(i, i.mirror).path(i.pts)); return p }

const grains = new Map<string, CanvasPattern>()
/** Pencil lead catching on paper. The same colour always gives the same grain. */
function grain(color: string): CanvasPattern {
  let g = grains.get(color)
  if (g) return g
  const ctx = makeCanvas(128, 128)
  ctx.fillStyle = color; ctx.fillRect(0, 0, 128, 128)
  const px = ctx.getImageData(0, 0, 128, 128)
  let seed = 7
  for (let n = 3; n < px.data.length; n += 4) { seed = (seed * 16807) % 2147483647; const v = seed / 2147483647; px.data[n] = v < 0.16 ? 70 + v * 500 : 190 + v * 65 }
  ctx.putImageData(px, 0, 0)
  g = ctx.createPattern(ctx.canvas, 'repeat')!
  if (grains.size > 60) grains.clear()
  grains.set(color, g)
  return g
}
export function paintStroke(ctx: Ctx, i: Pick<StrokeItem, 'tool' | 'color' | 'opacity'>, path: Path2D, alpha = 1) {
  ctx.save()
  if (i.tool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000' }
  else { ctx.globalAlpha = i.opacity * alpha; ctx.fillStyle = i.tool === 'pencil' ? grain(i.color) : i.color }
  ctx.fill(path); ctx.restore()
}

// ── Everything else ─────────────────────────────────────────────────────────
function shapePath(i: ShapeItem, flip?: number) {
  const p = new Path2D(), fx = (x: number) => (flip === undefined ? x : 2 * flip - x)
  const x1 = fx(i.x1), x2 = fx(i.x2)
  if (i.shape === 'rect') p.rect(Math.min(x1, x2), Math.min(i.y1, i.y2), Math.abs(x2 - x1), Math.abs(i.y2 - i.y1))
  else if (i.shape === 'ellipse') p.ellipse((x1 + x2) / 2, (i.y1 + i.y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(i.y2 - i.y1) / 2, 0, 0, Math.PI * 2)
  else { p.moveTo(x1, i.y1); const [cx, cy] = curveControl(i); if (i.shape === 'curve') p.quadraticCurveTo(fx(cx), cy, x2, i.y2); else p.lineTo(x2, i.y2) }
  return p
}
function paintMeasure(ctx: Ctx, i: MeasureItem) {
  const a = Math.atan2(i.y2 - i.y1, i.x2 - i.x1), tx = -Math.sin(a) * 14, ty = Math.cos(a) * 14
  ctx.strokeStyle = i.color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath()
  ctx.moveTo(i.x1, i.y1); ctx.lineTo(i.x2, i.y2)
  for (const [x, y] of [[i.x1, i.y1], [i.x2, i.y2]]) { ctx.moveTo(x - tx, y - ty); ctx.lineTo(x + tx, y + ty) }
  ctx.stroke()
  if (!i.label) return
  const size = 26, w = textWidth(i.label, size) + 20, h = 38, x = (i.x1 + i.x2) / 2, y = (i.y1 + i.y2) / 2
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 8); ctx.fill(); ctx.lineWidth = 2; ctx.stroke()
  ctx.fillStyle = '#2a1019'; ctx.font = textFont(size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i.label, x, y + 1)
}
function paintGroup(ctx: Ctx, g: GroupItem, alpha: number) {
  const c = makeCanvas(ctx.canvas.width, ctx.canvas.height)
  c.setTransform(ctx.getTransform())
  g.items.forEach((i) => paint(c, i))
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = g.opacity * alpha; ctx.drawImage(c.canvas, 0, 0); ctx.restore()
}
export function paint(ctx: Ctx, i: Item, alpha = 1) {
  if (i.type === 'stroke') return paintStroke(ctx, i, strokePath(i), alpha)
  if (i.type === 'group') return paintGroup(ctx, i, alpha)
  ctx.save(); ctx.globalAlpha = alpha
  switch (i.type) {
    case 'shape':
      ctx.globalAlpha = alpha * i.opacity; ctx.lineWidth = i.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = i.color
      for (const f of i.mirror === undefined ? [undefined] : [undefined, i.mirror]) { const p = shapePath(i, f); if (i.fill && (i.shape === 'rect' || i.shape === 'ellipse')) ctx.fill(p); else ctx.stroke(p) }
      break
    case 'measure': paintMeasure(ctx, i); break
    case 'text': ctx.fillStyle = i.color; ctx.font = textFont(i.size); ctx.textBaseline = 'top'; i.text.split('\n').forEach((l, n) => ctx.fillText(l, i.x, i.y + n * lineHeight(i.size) + i.size * 0.1)); break
    case 'image': { const img = pictures.get(i.path)?.img; if (img) ctx.drawImage(img, i.x, i.y, i.w, i.h); break }
  }
  ctx.restore()
}
const isDark = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) && [1, 3, 5].reduce((s, n, i) => s + parseInt(hex.slice(n, n + 2), 16) * [0.3, 0.59, 0.11][i], 0) < 110
export function paintGuide(ctx: Ctx, d: Doc) {
  if (!d.guide || !GUIDES[d.guide]) return
  const g = GUIDES[d.guide], k = Math.min(d.height / 1600, d.width / 700), c = isDark(d.background) ? '#cfe3f7' : '#2f5f8f'
  ctx.save()
  ctx.translate(d.width / 2, d.height / 2); ctx.scale(k, k); ctx.translate(0, -800)
  ctx.strokeStyle = ctx.fillStyle = c; ctx.lineCap = ctx.lineJoin = 'round'
  ctx.globalAlpha = 0.42; ctx.lineWidth = 2.6; g.outline.forEach((p) => ctx.stroke(new Path2D(p)))
  ctx.globalAlpha = 0.32; ctx.lineWidth = 1.8; ctx.setLineDash([9, 8]); g.detail.forEach((p) => ctx.stroke(new Path2D(p)))
  ctx.setLineDash([]); ctx.globalAlpha = 0.6; ctx.font = textFont(20, 500); g.labels?.forEach(([t, y]) => ctx.fillText(t, -330, y - 8))
  ctx.restore()
}

// ── Pictures placed on layers ───────────────────────────────────────────────
interface Picture { img: HTMLImageElement | null; load: Promise<boolean> }
const pictures = new Map<string, Picture>()
/** Loads a picture once. Resolves to false if it could not be opened; asking again then retries. */
export function loadPicture(path: string): Promise<boolean> {
  const hit = pictures.get(path)
  if (hit) return hit.load
  const p: Picture = { img: null, load: Promise.resolve(false) }
  p.load = privateUrl(path).then((url) => (url ? loadBitmap(url) : Promise.reject(new Error('missing')))).then((img) => { p.img = img; return true }).catch(() => { pictures.delete(path); return false })
  pictures.set(path, p)
  return p.load
}
export const pictureSize = (path: string) => { const i = pictures.get(path)?.img; return i ? { w: i.naturalWidth, h: i.naturalHeight } : null }
export const loadPictures = async (d: Doc) => (await Promise.all([...docImages(d)].map(loadPicture))).every(Boolean)
export const loadFont = () => document.fonts.load(textFont(24)).catch(() => [])

// ── Layer cache ─────────────────────────────────────────────────────────────
interface Mark { canvas: HTMLCanvasElement; items: Item[] }
interface Cached { ctx: Ctx; items: Item[]; marks: Mark[] }
const starts = (all: Item[], first: Item[]) => first.length <= all.length && first.every((i, n) => i === all[n])
/** Keeps a finished picture of each layer. Adding a stroke draws only that stroke; undo goes back to a recent mark instead of the start. */
export class LayerCache {
  private map = new Map<string, Cached>()
  readonly k: number; private w: number; private h: number
  constructor(w: number, h: number, k: number) { this.w = w; this.h = h; this.k = k }
  private fresh() { const c = makeCanvas(this.w * this.k, this.h * this.k); c.setTransform(this.k, 0, 0, this.k, 0, 0); return c }
  get(layer: Layer): HTMLCanvasElement {
    let c = this.map.get(layer.id)
    if (!c) this.map.set(layer.id, c = { ctx: this.fresh(), items: [], marks: [] })
    if (c.items === layer.items) return c.ctx.canvas
    if (!starts(layer.items, c.items)) {
      while (c.marks.length && !starts(layer.items, c.marks.at(-1)!.items)) c.marks.pop()
      const mark = c.marks.at(-1)
      c.ctx.save(); c.ctx.setTransform(1, 0, 0, 1, 0, 0); c.ctx.clearRect(0, 0, c.ctx.canvas.width, c.ctx.canvas.height)
      if (mark) c.ctx.drawImage(mark.canvas, 0, 0)
      c.ctx.restore()
      c.items = mark?.items ?? []
    }
    for (let n = c.items.length; n < layer.items.length; n++) paint(c.ctx, layer.items[n])
    c.items = layer.items
    if (c.items.length - (c.marks.at(-1)?.items.length ?? 0) >= 60) {
      const m = this.fresh(); m.setTransform(1, 0, 0, 1, 0, 0); m.drawImage(c.ctx.canvas, 0, 0)
      c.marks = [...c.marks.slice(-1), { canvas: m.canvas, items: c.items }]
    }
    return c.ctx.canvas
  }
  keep(ids: string[]) { for (const id of this.map.keys()) if (!ids.includes(id)) this.map.delete(id) }
  clear() { this.map.clear() }
}

/** The whole sketch on one canvas. With a cache it is quick; without one it is redrawn from the strokes at any size. */
export function flatten(d: Doc, { scale = 1, background = true, guide = false, cache }: { scale?: number; background?: boolean; guide?: boolean; cache?: LayerCache } = {}): HTMLCanvasElement {
  const out = makeCanvas(d.width * scale, d.height * scale)
  if (background) { out.fillStyle = d.background; out.fillRect(0, 0, out.canvas.width, out.canvas.height) }
  if (guide) { out.save(); out.scale(scale, scale); paintGuide(out, d); out.restore() }
  out.imageSmoothingQuality = 'high'
  const once = cache ?? new LayerCache(d.width, d.height, scale)
  for (const l of d.layers) {
    if (!l.visible || !l.items.length) continue
    out.globalAlpha = l.opacity
    out.drawImage(once.get(l), 0, 0, out.canvas.width, out.canvas.height)
    if (!cache) once.clear()
  }
  return out.canvas
}
export const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/png'))
export function download(blob: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob)
  a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Sketch'}.png`
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

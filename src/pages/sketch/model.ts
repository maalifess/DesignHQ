// What a sketch is made of. Everything is immutable: an edit makes a new document that shares its unchanged parts,
// which is what lets undo keep plain snapshots and lets the renderer see exactly which layers changed.
import type { GuideId } from './guides'

export type StrokeTool = 'pencil' | 'ink' | 'marker' | 'eraser'
export type ShapeTool = 'line' | 'rect' | 'ellipse' | 'curve'
export type ToolId = 'move' | StrokeTool | ShapeTool | 'text' | 'measure'
/** `pts` is flat: x, y, pressure, x, y, pressure… `mirror` is the x position of the fold the stroke is repeated across. */
export interface StrokeItem { type: 'stroke'; tool: StrokeTool; color: string; size: number; opacity: number; mirror?: number; pts: number[] }
export interface ShapeItem { type: 'shape'; shape: ShapeTool; color: string; size: number; opacity: number; fill?: boolean; mirror?: number; x1: number; y1: number; x2: number; y2: number; cx?: number; cy?: number }
export interface TextItem { type: 'text'; text: string; color: string; size: number; x: number; y: number }
export interface MeasureItem { type: 'measure'; label: string; color: string; x1: number; y1: number; x2: number; y2: number }
export interface ImageItem { type: 'image'; path: string; x: number; y: number; w: number; h: number }
/** Made by merging a layer that has its own erasing or opacity. */
export interface GroupItem { type: 'group'; opacity: number; items: Item[] }
export type Item = StrokeItem | ShapeItem | TextItem | MeasureItem | ImageItem | GroupItem
export interface Layer { id: string; name: string; visible: boolean; opacity: number; locked: boolean; items: Item[] }
export interface Doc { version: 1; width: number; height: number; background: string; guide: GuideId | null; guideVisible: boolean; layers: Layer[] }

export type PaperId = 'portrait' | 'landscape' | 'square'
export const PAPERS: Record<PaperId, readonly [width: number, height: number]> = { portrait: [1200, 1600], landscape: [1600, 1200], square: [1400, 1400] }
export const newLayer = (name: string, items: Item[] = [], locked = false): Layer => ({ id: crypto.randomUUID(), name, visible: true, opacity: 1, locked, items })
export const newDoc = (width: number, height: number, layers = [newLayer('Drawing')]): Doc => ({ version: 1, width, height, background: '#ffffff', guide: null, guideVisible: true, layers })
/** A picture with no strokes yet: the picture becomes a locked layer to draw over. */
export function docFromPicture(path: string, w: number, h: number): Doc {
  const k = 1600 / Math.max(w, h, 1), width = Math.max(200, Math.round(w * k)), height = Math.max(200, Math.round(h * k))
  return newDoc(width, height, [newLayer('Original picture', [{ type: 'image', path, x: 0, y: 0, w: width, h: height }], true), newLayer('Drawing')])
}
export const hasWork = (d: Doc) => d.layers.some((l) => l.items.length > 0)

const ok = (...n: unknown[]) => n.every((v) => typeof v === 'number' && Number.isFinite(v))
const isItem = (v: unknown): v is Item => {
  const i = v as Item
  if (!i || typeof i !== 'object') return false
  switch (i.type) {
    case 'stroke': return Array.isArray(i.pts) && i.pts.length >= 3 && ok(i.size, i.opacity, ...i.pts.slice(0, 3))
    case 'shape': return ok(i.x1, i.y1, i.x2, i.y2, i.size, i.opacity)
    case 'measure': return ok(i.x1, i.y1, i.x2, i.y2)
    case 'text': return typeof i.text === 'string' && ok(i.x, i.y, i.size)
    case 'image': return typeof i.path === 'string' && ok(i.x, i.y, i.w, i.h)
    case 'group': return Array.isArray(i.items) && i.items.every(isItem)
    default: return false
  }
}
/** Reads a saved document, or returns null if it isn't one. */
export function readDoc(raw: unknown): Doc | null {
  const d = raw as Doc | null
  if (!d || typeof d !== 'object' || !ok(d.width, d.height) || d.width < 1 || d.height < 1 || !Array.isArray(d.layers)) return null
  const layers = d.layers.filter((l) => l && Array.isArray(l.items)).map((l, i): Layer => ({
    id: l.id || crypto.randomUUID(), name: l.name || `Layer ${i + 1}`, visible: l.visible !== false, opacity: ok(l.opacity) ? l.opacity : 1, locked: Boolean(l.locked), items: l.items.filter(isItem),
  }))
  return { version: 1, width: d.width, height: d.height, background: d.background || '#ffffff', guide: d.guide ?? null, guideVisible: d.guideVisible !== false, layers: layers.length ? layers : [newLayer('Drawing')] }
}
export function imagePaths(items: Item[], out = new Set<string>()): Set<string> {
  for (const i of items) { if (i.type === 'image') out.add(i.path); else if (i.type === 'group') imagePaths(i.items, out) }
  return out
}
export const docImages = (d: Doc) => { const s = new Set<string>(); d.layers.forEach((l) => imagePaths(l.items, s)); return s }
export function swapPaths(d: Doc, map: Map<string, string>): Doc {
  const swap = (i: Item): Item => (i.type === 'image' ? { ...i, path: map.get(i.path) ?? i.path } : i.type === 'group' ? { ...i, items: i.items.map(swap) } : i)
  return { ...d, layers: d.layers.map((l) => ({ ...l, items: l.items.map(swap) })) }
}

// ── Geometry ────────────────────────────────────────────────────────────────
export type Box = [x1: number, y1: number, x2: number, y2: number]
const LINE = 1.25
export const textFont = (size: number, weight = 600) => `${weight} ${size}px 'Hanken Grotesk Variable', system-ui, sans-serif`
let ruler: CanvasRenderingContext2D | null = null
export function textWidth(text: string, size: number) {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = textFont(size)
  return Math.max(...text.split('\n').map((l) => ruler!.measureText(l).width), size / 2)
}
export const lineHeight = (size: number) => size * LINE
const shapeControl = (i: ShapeItem) => [i.cx ?? (i.x1 + i.x2) / 2, i.cy ?? (i.y1 + i.y2) / 2] as const

export function boxOf(i: Item): Box {
  const grow = (b: Box, by: number, mirror?: number): Box => {
    const g: Box = [b[0] - by, b[1] - by, b[2] + by, b[3] + by]
    return mirror === undefined ? g : [Math.min(g[0], 2 * mirror - g[2]), g[1], Math.max(g[2], 2 * mirror - g[0]), g[3]]
  }
  switch (i.type) {
    case 'stroke': {
      const b: Box = [Infinity, Infinity, -Infinity, -Infinity]
      for (let n = 0; n < i.pts.length; n += 3) { b[0] = Math.min(b[0], i.pts[n]); b[1] = Math.min(b[1], i.pts[n + 1]); b[2] = Math.max(b[2], i.pts[n]); b[3] = Math.max(b[3], i.pts[n + 1]) }
      return grow(b, i.size / 2, i.mirror)
    }
    case 'shape': { const [cx, cy] = i.shape === 'curve' ? [(i.x1 + i.x2) / 4 + shapeControl(i)[0] / 2, (i.y1 + i.y2) / 4 + shapeControl(i)[1] / 2] : [i.x1, i.y1]; return grow([Math.min(i.x1, i.x2, cx), Math.min(i.y1, i.y2, cy), Math.max(i.x1, i.x2, cx), Math.max(i.y1, i.y2, cy)], i.size / 2, i.mirror) }
    case 'measure': return grow([Math.min(i.x1, i.x2), Math.min(i.y1, i.y2), Math.max(i.x1, i.x2), Math.max(i.y1, i.y2)], 22)
    case 'text': return [i.x, i.y, i.x + textWidth(i.text, i.size), i.y + i.text.split('\n').length * lineHeight(i.size)]
    case 'image': return [i.x, i.y, i.x + i.w, i.y + i.h]
    case 'group': return i.items.map(boxOf).reduce<Box>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity])
  }
}
function toSegment(x: number, y: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1, len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len)) : 0
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy)
}
/** Is (x, y) on the item, give or take `slack`? Erasing can't be picked up. */
export function hits(i: Item, x: number, y: number, slack: number): boolean {
  if (i.type === 'stroke' && i.tool === 'eraser') return false
  const b = boxOf(i)
  if (x < b[0] - slack || x > b[2] + slack || y < b[1] - slack || y > b[3] + slack) return false
  const xs = 'mirror' in i && i.mirror !== undefined ? [x, 2 * i.mirror - x] : [x]
  switch (i.type) {
    case 'stroke': return xs.some((px) => {
      if (i.pts.length < 6) return Math.hypot(px - i.pts[0], y - i.pts[1]) <= i.size / 2 + slack
      for (let n = 3; n < i.pts.length; n += 3) if (toSegment(px, y, i.pts[n - 3], i.pts[n - 2], i.pts[n], i.pts[n + 1]) <= i.size / 2 + slack) return true
      return false
    })
    case 'shape': return xs.some((px) => {
      const near = i.size / 2 + slack
      if (i.fill && i.shape !== 'line' && i.shape !== 'curve') return px >= Math.min(i.x1, i.x2) - near && px <= Math.max(i.x1, i.x2) + near
      if (i.shape === 'line') return toSegment(px, y, i.x1, i.y1, i.x2, i.y2) <= near
      if (i.shape === 'rect') return Math.min(toSegment(px, y, i.x1, i.y1, i.x2, i.y1), toSegment(px, y, i.x2, i.y1, i.x2, i.y2), toSegment(px, y, i.x2, i.y2, i.x1, i.y2), toSegment(px, y, i.x1, i.y2, i.x1, i.y1)) <= near
      const [cx, cy] = shapeControl(i), at = (t: number): [number, number] => i.shape === 'curve'
        ? [(1 - t) ** 2 * i.x1 + 2 * t * (1 - t) * cx + t * t * i.x2, (1 - t) ** 2 * i.y1 + 2 * t * (1 - t) * cy + t * t * i.y2]
        : [(i.x1 + i.x2) / 2 + (Math.cos(t * 2 * Math.PI) * (i.x2 - i.x1)) / 2, (i.y1 + i.y2) / 2 + (Math.sin(t * 2 * Math.PI) * (i.y2 - i.y1)) / 2]
      for (let n = 1; n <= 40; n++) if (toSegment(px, y, ...at((n - 1) / 40), ...at(n / 40)) <= near) return true
      return false
    })
    case 'measure': return toSegment(x, y, i.x1, i.y1, i.x2, i.y2) <= 26 + slack
    case 'group': return i.items.some((c) => hits(c, x, y, slack))
    default: return true
  }
}
export function moved(i: Item, dx: number, dy: number): Item {
  switch (i.type) {
    case 'stroke': return { ...i, pts: i.pts.map((v, n) => (n % 3 === 0 ? v + dx : n % 3 === 1 ? v + dy : v)) }
    case 'shape': return { ...i, x1: i.x1 + dx, y1: i.y1 + dy, x2: i.x2 + dx, y2: i.y2 + dy, ...(i.cx !== undefined && { cx: i.cx + dx, cy: i.cy! + dy }) }
    case 'measure': return { ...i, x1: i.x1 + dx, y1: i.y1 + dy, x2: i.x2 + dx, y2: i.y2 + dy }
    case 'group': return { ...i, items: i.items.map((c) => moved(c, dx, dy)) }
    default: return { ...i, x: i.x + dx, y: i.y + dy }
  }
}
export const curveControl = shapeControl

// Geometry, layout and text measuring for mood boards. No React in here.
import { hexToHsl, isHex } from '@/lib/images'
import type { BoardItem, Swatch } from '@/lib/types'

export interface Box { x: number; y: number; w: number; h: number }
export type Point = { x: number; y: number }
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const rad = (deg: number) => (deg * Math.PI) / 180
export const spin = (p: Point, deg: number): Point => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c } }
export const tidyAngle = (deg: number) => { const a = ((((deg + 180) % 360) + 360) % 360) - 180; return Math.round(a * 10) / 10 }
export const centre = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

/** The upright box around an item, allowing for its rotation. */
export function outline(i: BoardItem): Box {
  if (!i.rotation) return { x: i.x, y: i.y, w: i.w, h: i.h }
  const c = Math.abs(Math.cos(rad(i.rotation))), s = Math.abs(Math.sin(rad(i.rotation)))
  const w = i.w * c + i.h * s, h = i.w * s + i.h * c, m = centre(i)
  return { x: m.x - w / 2, y: m.y - h / 2, w, h }
}
export function around(items: BoardItem[]): Box | null {
  if (!items.length) return null
  const b = items.map(outline)
  const x = Math.min(...b.map((o) => o.x)), y = Math.min(...b.map((o) => o.y))
  return { x, y, w: Math.max(...b.map((o) => o.x + o.w)) - x, h: Math.max(...b.map((o) => o.y + o.h)) - y }
}
export const touches = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Makes stored or pasted items safe to draw: finite numbers, known types, unique ids. */
export function cleanItems(raw: unknown): BoardItem[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const n = (v: unknown, d: number, lo: number, hi: number) => clamp(typeof v === 'number' && Number.isFinite(v) ? v : d, lo, hi)
  const s = (v: unknown) => (typeof v === 'string' ? v : undefined)
  return raw.flatMap((r, index): BoardItem[] => {
    if (!r || typeof r !== 'object' || !['image', 'note', 'colour', 'text'].includes(r.type)) return []
    const id = s(r.id) && !seen.has(r.id) ? (r.id as string) : crypto.randomUUID()
    seen.add(id)
    const item: BoardItem = { id, type: r.type, x: n(r.x, 0, -1e5, 1e5), y: n(r.y, 0, -1e5, 1e5), w: n(r.w, 200, 8, 2e4), h: n(r.h, 200, 8, 2e4), rotation: n(r.rotation, 0, -360, 360), z: n(r.z, index + 1, -1e6, 1e6) }
    if (item.type === 'image') { if (!s(r.path)) return []; item.path = r.path }
    if (item.type === 'colour') { item.hex = isHex(s(r.hex) ?? '') ? r.hex : '#888888'; item.name = s(r.name) ?? '' }
    if (item.type === 'note' || item.type === 'text') item.text = s(r.text) ?? ''
    return [item]
  })
}

// ── Order ───────────────────────────────────────────────────────────────────
export const byOrder = (items: BoardItem[]) => [...items].sort((a, b) => a.z - b.z)
export const topOf = (items: BoardItem[]) => items.reduce((m, i) => Math.max(m, i.z), 0)
const renumber = (items: BoardItem[], order: BoardItem[]) => { const z = new Map(order.map((o, k) => [o.id, k + 1])); return items.map((i) => (i.z === z.get(i.id) ? i : { ...i, z: z.get(i.id)! })) }
/** One step past the next item that overlaps, or all the way with `far`. */
export function reorder(items: BoardItem[], ids: Set<string>, dir: 1 | -1, far = false): BoardItem[] {
  const order = byOrder(items), mine = order.filter((i) => ids.has(i.id)), rest = order.filter((i) => !ids.has(i.id))
  if (!mine.length) return items
  if (far) return renumber(items, dir > 0 ? [...rest, ...mine] : [...mine, ...rest])
  const edge = order.indexOf(dir > 0 ? mine[mine.length - 1] : mine[0]), boxes = mine.map(outline)
  const beyond = (dir > 0 ? order.slice(edge + 1) : order.slice(0, edge).reverse()).filter((i) => !ids.has(i.id))
  const next = beyond.find((i) => boxes.some((b) => touches(b, outline(i)))) ?? beyond[0]
  if (!next) return renumber(items, dir > 0 ? [...rest, ...mine] : [...mine, ...rest])
  const at = rest.indexOf(next) + (dir > 0 ? 1 : 0)
  return renumber(items, [...rest.slice(0, at), ...mine, ...rest.slice(at)])
}

// ── Snapping ────────────────────────────────────────────────────────────────
export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
const stops = (b: Box, axis: 'x' | 'y') => (axis === 'x' ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.y, b.y + b.h / 2, b.y + b.h])
/** The nearest line for any of `lines` along an axis, within `reach`. */
export function nearest(lines: number[], others: Box[], axis: 'x' | 'y', reach: number): { shift: number; at: number; box: Box } | null {
  let best: { shift: number; at: number; box: Box } | null = null
  for (const box of others) for (const at of stops(box, axis)) for (const l of lines) {
    const shift = at - l
    if (Math.abs(shift) <= reach && (!best || Math.abs(shift) < Math.abs(best.shift) - 1e-6)) best = { shift, at, box }
  }
  return best
}
export function guideFor(axis: 'x' | 'y', at: number, a: Box, b: Box): Guide {
  return axis === 'x' ? { axis, at, from: Math.min(a.y, b.y), to: Math.max(a.y + a.h, b.y + b.h) } : { axis, at, from: Math.min(a.x, b.x), to: Math.max(a.x + a.w, b.x + b.w) }
}
export function snapMove(box: Box, others: Box[], reach: number): { dx: number; dy: number; guides: Guide[] } {
  const sx = nearest(stops(box, 'x'), others, 'x', reach), sy = nearest(stops(box, 'y'), others, 'y', reach)
  const moved = { ...box, x: box.x + (sx?.shift ?? 0), y: box.y + (sy?.shift ?? 0) }
  return { dx: sx?.shift ?? 0, dy: sy?.shift ?? 0, guides: [...(sx ? [guideFor('x', sx.at, moved, sx.box)] : []), ...(sy ? [guideFor('y', sy.at, moved, sy.box)] : [])] }
}

// ── Text ────────────────────────────────────────────────────────────────────
export const NOTE = { size: 16, line: 22, pad: 14, font: "'Hanken Grotesk Variable', system-ui, sans-serif" }
export const HEAD = { line: 1.25, font: 'Rufina, Georgia, serif' }
let pen: CanvasRenderingContext2D | null = null
function widthOf(text: string, font: string) { pen ??= document.createElement('canvas').getContext('2d')!; pen.font = font; return pen.measureText(text).width }
export function wrap(text: string, width: number, font: string): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(?<=\s)/)) {
      if (widthOf((line + word).trimEnd(), font) <= width) { line += word; continue }
      if (line) out.push(line.trimEnd())
      line = word
      while (widthOf(line.trimEnd(), font) > width && line.length > 1) {
        let n = line.length - 1
        while (n > 1 && widthOf(line.slice(0, n), font) > width) n--
        out.push(line.slice(0, n)); line = line.slice(n)
      }
    }
    out.push(line.trimEnd())
  }
  return out
}
export const noteFont = `400 ${NOTE.size}px ${NOTE.font}`
export const headFont = (size: number) => `700 ${size}px ${HEAD.font}`
export const headSize = (i: BoardItem) => i.h / (HEAD.line * Math.max(1, (i.text ?? '').split('\n').length))
/** Boxes that hold words are always big enough for them. */
export function fitText(i: BoardItem, size = headSize(i)): BoardItem {
  if (i.type === 'note') { const need = wrap(i.text ?? '', i.w - NOTE.pad * 2 - 1, noteFont).length * NOTE.line + NOTE.pad * 2; return need > i.h ? { ...i, h: need } : i }
  if (i.type !== 'text') return i
  const lines = (i.text || 'Heading').split('\n')
  return { ...i, w: Math.ceil(Math.max(size, ...lines.map((l) => widthOf(l, headFont(size))))) + 4, h: lines.length * size * HEAD.line }
}

// ── Making things ───────────────────────────────────────────────────────────
export function make(type: BoardItem['type'], at: Point, extra: Partial<BoardItem> = {}): BoardItem {
  const size = { image: [260, 340], note: [200, 130], colour: [120, 150], text: [200, 50] }[type]
  const w = extra.w ?? size[0], h = extra.h ?? size[1]
  const item: BoardItem = { id: crypto.randomUUID(), type, rotation: 0, z: 0, ...extra, w, h, x: at.x - w / 2, y: at.y - h / 2 }
  if (type !== 'text') return fitText(item)
  const fit = fitText(item); return { ...fit, x: at.x - fit.w / 2 }
}
/** Lays new pictures out in short rows around a point, all the same height. */
export function placePictures(pics: { path: string; width: number | null; height: number | null }[], at: Point): BoardItem[] {
  const H = pics.length > 1 ? 240 : 340, gap = 20, perRow = Math.ceil(Math.sqrt(pics.length * 1.4))
  const sized = pics.map((p) => { const ratio = clamp((p.width || 3) / (p.height || 4), 0.2, 5); const w = Math.min((pics.length > 1 ? H : clamp(p.height ?? H, 140, H)) * ratio, 520); return make('image', { x: 0, y: 0 }, { path: p.path, w, h: w / ratio }) })
  const rows = Array.from({ length: Math.ceil(sized.length / perRow) }, (_, r) => sized.slice(r * perRow, (r + 1) * perRow))
  let y = at.y - (rows.length * (H + gap) - gap) / 2
  return rows.flatMap((row) => {
    let x = at.x - (row.reduce((s, i) => s + i.w + gap, -gap)) / 2
    const out = row.map((i) => { const o = { ...i, x, y }; x += i.w + gap; return o })
    y += Math.max(...row.map((i) => i.h)) + gap
    return out
  })
}
/** A justified layout: every row is exactly as wide as the others, pictures keep their proportions and reading order. */
export function tidy(items: BoardItem[], only?: Set<string>): BoardItem[] {
  const pics = items.filter((i) => i.type === 'image' && (!only || only.has(i.id)))
  if (pics.length < 2) return items
  const start = around(pics)!, gap = 16
  const area = pics.reduce((s, i) => s + i.w * i.h, 0), avg = Math.sqrt(area / pics.length)
  const W = clamp(Math.sqrt(area * 1.6), avg * 1.6, 6000), target = avg * 0.95
  const order = [...pics].sort((a, b) => { const p = centre(a), q = centre(b); return Math.round(p.y / (avg * 0.8)) - Math.round(q.y / (avg * 0.8)) || p.x - q.x })
  const rows: BoardItem[][] = [[]]
  const ratio = (i: BoardItem) => i.w / i.h
  const rowHeight = (row: BoardItem[]) => (W - gap * (row.length - 1)) / row.reduce((s, i) => s + ratio(i), 0)
  for (const i of order) {
    const row = rows[rows.length - 1]
    if (row.length && Math.abs(rowHeight([...row, i]) - target) > Math.abs(rowHeight(row) - target)) rows.push([i]); else row.push(i)
  }
  const last = rows[rows.length - 1]
  if (rows.length > 1 && rowHeight(last) > target * 1.7) { rows.pop(); rows[rows.length - 1].push(...last) }
  const placed = new Map<string, BoardItem>()
  let y = start.y
  for (const row of rows) {
    const h = rowHeight(row); let x = start.x
    for (const i of row) { const w = h * ratio(i); placed.set(i.id, { ...i, x, y, w, h, rotation: 0 }); x += w + gap }
    y += h + gap
  }
  // Notes, colours and headings the pictures now cover move to a row underneath.
  if (!only) {
    const block = { x: start.x, y: start.y, w: W, h: y - gap - start.y }
    let x = start.x, tall = 0; y += gap
    for (const i of byOrder(items)) {
      if (i.type === 'image' || !touches(outline(i), block)) continue
      const o = outline(i)
      if (x > start.x && x + o.w > start.x + W) { x = start.x; y += tall + gap; tall = 0 }
      placed.set(i.id, { ...i, x: x + (o.w - i.w) / 2, y: y + (o.h - i.h) / 2 }); x += o.w + gap; tall = Math.max(tall, o.h)
    }
  }
  return items.map((i) => placed.get(i.id) ?? i)
}

// ── Colours and links ───────────────────────────────────────────────────────
export function mergePalette(into: Swatch[], more: Swatch[]): Swatch[] {
  const have = new Set(into.map((c) => c.hex.toLowerCase()))
  return [...into, ...more.filter((c) => { const h = c.hex.toLowerCase(); return !have.has(h) && have.add(h) })]
}
export const FAMILIES = [
  { id: 'red', label: 'Red', hex: '#b3212f' }, { id: 'pink', label: 'Pink', hex: '#e58aa6' }, { id: 'orange', label: 'Orange', hex: '#e27b2c' }, { id: 'yellow', label: 'Yellow', hex: '#f0c23a' },
  { id: 'green', label: 'Green', hex: '#3f8a5a' }, { id: 'blue', label: 'Blue', hex: '#3a6ea8' }, { id: 'purple', label: 'Purple', hex: '#7c4b9a' }, { id: 'brown', label: 'Brown', hex: '#7a4d30' },
  { id: 'light', label: 'White and cream', hex: '#f4efe6' }, { id: 'grey', label: 'Grey', hex: '#8f9197' }, { id: 'dark', label: 'Black', hex: '#1c1a1d' },
] as const
export type Family = (typeof FAMILIES)[number]['id']
export function familyOf(hex: string): Family {
  if (!isHex(hex)) return 'grey'
  const [h, s, l] = hexToHsl(hex)
  if (l < 0.1) return 'dark'
  if (l > 0.93 || (l > 0.84 && s < 0.45)) return 'light'
  if (s < 0.12) return l < 0.22 ? 'dark' : 'grey'
  if (h >= 15 && h < 50 && l < 0.4) return 'brown'
  if (h < 12 || h >= 345) return l > 0.68 ? 'pink' : 'red'
  if (h < 42) return 'orange'
  if (h < 68) return 'yellow'
  if (h < 170) return 'green'
  if (h < 252) return 'blue'
  return h < 305 ? 'purple' : 'pink'
}
/** Only web addresses may become links. Returns null for anything else, including javascript: and data:. */
export function webLink(text: string | null | undefined): string | null {
  const t = text?.trim()
  if (!t) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[\w.-]+:\d/.test(t) ? t : `https://${t}`)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.href : null
  } catch { return null }
}

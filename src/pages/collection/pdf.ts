// Draws the tech pack and lookbook. Loaded only when she exports, because jsPDF is large.
import { jsPDF } from 'jspdf'
import { LOOK_STATUS, MATERIAL_KIND, MATERIAL_STATUS, PATTERN_STAGE, stageName } from '@/lib/constants'
import { formatDay, num, plural, slugify } from '@/lib/format'
import { isHex, loadBitmap, privateUrl } from '@/lib/images'
import type { Look, Material, Pattern, Project } from '@/lib/types'
import { cost, materialsFor, patternsFor } from './shared'

export interface PackData { project: Project; looks: Look[]; patterns: Pattern[]; materials: Material[]; currency: string }
/** `missing`: pictures that wouldn't open. `dropped`: some letters or symbols couldn't be drawn. */
export interface Outcome { missing: number; dropped: boolean }
type Progress = (done: number, of: number) => void
type RGB = [number, number, number]
const INK: RGB = [42, 16, 25], SOFT: RGB = [103, 82, 92], WINE: RGB = [122, 12, 38], LINE: RGB = [210, 211, 220], PAPER: RGB = [236, 239, 243]

// ── Text the built-in fonts can draw ────────────────────────────────────────
const SWAP: Record<string, string> = { '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-', '…': '...', '•': '-', '′': "'", '″': '"', '⁄': '/', '×': 'x', '→': '->', '≈': '~', '≤': '<=', '≥': '>=', '€': 'EUR ', '₨': 'Rs ', '₹': 'Rs ', '™': '(TM)', '\t': '    ' }
const drawable = (c: string) => { const n = c.codePointAt(0)!; return c === '\n' || (n >= 32 && n < 127) || (n > 160 && n < 256 && n !== 173) }
let dropped = false
/** Keeps Latin-1, swaps lookalikes for the rest, and drops what has no equivalent (emoji, other scripts). */
export function clean(text: string | null | undefined): string {
  let out = ''
  for (const c of (text ?? '').normalize('NFC').replace(/\r\n?/g, '\n')) {
    if (SWAP[c] !== undefined) out += SWAP[c]
    else if (drawable(c)) out += c
    else if (/\s/.test(c)) out += ' '
    else {
      const near = [...c.normalize('NFKD')].map((d) => SWAP[d] ?? (drawable(d) ? d : '')).join('')
      if (!near && !/[\p{M}\p{C}]/u.test(c)) dropped = true
      out += near
    }
  }
  return out.replace(/[^\S\n]{2,}/g, ' ').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// ── Pictures ────────────────────────────────────────────────────────────────
interface Picture { data: string; w: number; h: number }
async function picture(path: string | null, max: number): Promise<Picture | null> {
  if (!path) return null
  const url = await privateUrl(path)
  if (!url) return null
  // A copy the browser cached for an <img> may lack the headers a canvas needs, so fetch it afresh if the first try fails.
  const img = await loadBitmap(url).catch(() => fetch(url, { cache: 'reload' }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('missing')))).then(loadBitmap)).catch(() => null)
  if (!img?.naturalWidth) return null
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  try { return { data: canvas.toDataURL('image/jpeg', 0.86), w: img.naturalWidth, h: img.naturalHeight } } catch { return null }
}
const fitIn = (p: { w: number; h: number }, w: number, h: number) => { const k = Math.min(w / p.w, h / p.h); return { w: p.w * k, h: p.h * k } }

function placeholder(doc: jsPDF, x: number, y: number, w: number, h: number, label = 'No picture yet') {
  doc.setFillColor(...PAPER); doc.rect(x, y, w, h, 'F')
  const s = Math.min(w, h) * 0.16, cx = x + w / 2, cy = y + h / 2 - s * 0.3
  doc.setDrawColor(...SOFT); doc.setLineWidth(Math.max(0.3, s * 0.07)); doc.setLineCap('round'); doc.setLineJoin('round')
  doc.triangle(cx, cy, cx - s, cy + s * 0.62, cx + s, cy + s * 0.62)
  doc.line(cx, cy, cx, cy - s * 0.2)
  doc.lines([[s * 0.32, -s * 0.12, s * 0.22, -s * 0.52, -s * 0.02, -s * 0.5], [-s * 0.16, 0, -s * 0.22, s * 0.1, -s * 0.22, s * 0.2]], cx, cy - s * 0.2)
  if (w > 40) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...SOFT); doc.text(label, cx, cy + s * 0.62 + 8, { align: 'center' }) }
}

// ── A column of text that starts a new page when it is full ─────────────────
interface Style { size?: number; font?: 'helvetica' | 'times'; weight?: 'normal' | 'bold' | 'italic'; color?: RGB; x?: number; width?: number; after?: number; leading?: number }
const MM = 0.3528
class Flow {
  y: number
  doc: jsPDF; left: number; top: number; width: number; bottom: number
  running = ''
  constructor(doc: jsPDF, left = 18, top = 20) {
    this.doc = doc; this.left = left; this.top = top; this.y = top
    this.width = doc.internal.pageSize.getWidth() - left * 2; this.bottom = doc.internal.pageSize.getHeight() - 20
  }
  newPage() {
    this.doc.addPage(); this.y = this.top
    if (this.running) { this.one(this.running, { size: 9, color: SOFT }); this.y += 4 }
  }
  room(h: number) { if (this.y + h > this.bottom && this.y > this.top + 12) this.newPage() }
  set({ size = 10, font = 'helvetica', weight = 'normal', color = INK }: Style) { this.doc.setFont(font, weight); this.doc.setFontSize(size); this.doc.setTextColor(...color) }
  /** Lines of a text at this style, already cleaned and wrapped. */
  wrap(text: string, s: Style = {}): string[] { this.set(s); return clean(text) ? (this.doc.splitTextToSize(clean(text), s.width ?? this.width) as string[]) : [] }
  height(lines: number, s: Style = {}) { return lines * (s.size ?? 10) * MM * (s.leading ?? 1.38) }
  text(text: string, s: Style = {}) {
    const lh = this.height(1, s)
    for (const line of this.wrap(text, s)) {
      this.room(lh); this.set(s)
      this.doc.text(line, s.x ?? this.left, this.y + (s.size ?? 10) * MM)
      this.y += lh
    }
    this.y += s.after ?? 0
  }
  /** One line only, cut short if it is too long. */
  one(text: string, s: Style = {}) {
    let line = clean(text).replace(/\n/g, ' ')
    this.set(s)
    if (this.doc.getTextWidth(line) > (s.width ?? this.width)) { while (line && this.doc.getTextWidth(`${line}...`) > (s.width ?? this.width)) line = line.slice(0, -1); line = `${line.trimEnd()}...` }
    if (line) this.doc.text(line, s.x ?? this.left, this.y + (s.size ?? 10) * MM)
    this.y += this.height(1, s)
  }
  heading(text: string, keep = 20) { this.room(keep); this.text(text, { size: 12, font: 'times', weight: 'bold', color: WINE, after: 1.5 }) }
  section(title: string, body: string | null | undefined) { if (!clean(body)) return; this.heading(title); this.text(body!, { after: 5 }) }
  table(title: string, columns: { title: string; share: number; right?: boolean }[], rows: string[][]) {
    const total = columns.reduce((s, c) => s + c.share, 0), pad = 2, size = 9.5
    let x = this.left
    const cols = columns.map((c) => { const w = (c.share / total) * this.width, at = x; x += w; return { ...c, x: at, w } })
    const lh = this.height(1, { size })
    const head = () => {
      this.doc.setFillColor(...PAPER); this.doc.rect(this.left, this.y, this.width, lh + pad * 1.6, 'F')
      this.set({ size, weight: 'bold' })
      for (const c of cols) this.doc.text(c.title, c.right ? c.x + c.w - pad : c.x + pad, this.y + pad * 0.8 + size * MM, c.right ? { align: 'right' } : undefined)
      this.y += lh + pad * 1.6
    }
    const body = rows.map((row) => cols.map((c, i) => this.wrap(row[i] ?? '', { size, width: c.w - pad * 2 })))
    // A short table stays in one piece with its heading; a long one starts here and carries on.
    const whole = 9 + lh + pad * 1.6 + body.reduce((sum, cells) => sum + Math.max(1, ...cells.map((c) => c.length)) * lh + pad * 2, 0)
    this.room(whole < 90 ? whole : 30)
    this.text(title, { size: 12, font: 'times', weight: 'bold', color: WINE, after: 1.5 }); head()
    for (const cells of body) {
      let from = 0
      const count = Math.max(1, ...cells.map((c) => c.length))
      // A very long cell carries on over the page.
      while (from < count) {
        if (this.y + lh + pad * 2 > this.bottom || (from === 0 && count * lh + pad * 2 < 60 && this.y + count * lh + pad * 2 > this.bottom)) { this.newPage(); head() }
        const n = Math.min(count - from, Math.max(1, Math.floor((this.bottom - this.y - pad * 2) / lh)))
        this.set({ size })
        cells.forEach((lines, i) => lines.slice(from, from + n).forEach((l, j) => { const c = cols[i]; this.doc.text(l, c.right ? c.x + c.w - pad : c.x + pad, this.y + pad + j * lh + size * MM, c.right ? { align: 'right' } : undefined) }))
        this.y += n * lh + pad * 2; from += n
        this.doc.setDrawColor(...LINE); this.doc.setLineWidth(0.2); this.doc.line(this.left, this.y, this.left + this.width, this.y)
      }
    }
    this.y += 6
  }
}
const label = (look: Look, i: number) => clean(look.name) || `Look ${i + 1}`
const titleOf = (p: Project) => clean(p.title) || 'Collection'
const save = (doc: jsPDF, p: Project, kind: string) => { doc.setProperties({ title: `${titleOf(p)} ${kind}` }); doc.save(`${slugify(clean(p.title)) || 'collection'}-${kind}.pdf`) }

// ── Tech pack ───────────────────────────────────────────────────────────────
export async function techPack({ project, looks, patterns, materials, currency }: PackData, progress: Progress): Promise<Outcome> {
  dropped = false
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const f = new Flow(doc)
  let missing = 0
  const cover = await picture(project.cover_path, 1000)
  if (project.cover_path && !cover) missing++
  const pictures: (Picture | null)[] = []
  for (const [i, look] of looks.entries()) {
    progress(i + 1, looks.length)
    pictures.push(await picture(look.image_path, 1500))
    if (look.image_path && !pictures[i]) missing++
  }

  let coverBottom = 0
  if (cover) { const s = fitIn(cover, 62, 84), x = f.left + f.width - s.w; doc.addImage(cover.data, 'JPEG', x, f.top, s.w, s.h, undefined, 'FAST'); coverBottom = f.top + s.h + 8 }
  const width = cover ? f.width - 72 : f.width
  f.text(titleOf(project), { size: 30, font: 'times', weight: 'bold', color: WINE, width, leading: 1.12, after: 3 })
  f.text('Tech pack', { size: 13, color: SOFT, width, after: 5 })
  const facts: [string, string | null][] = [['Course', project.season], ['Type', project.category], ['Due', project.due_on && formatDay(project.due_on, { year: true, weekday: true })], ['Stage', stageName(project.stage_num)], ['Looks', String(looks.length)]]
  for (const [k, value] of facts) {
    const lines = f.wrap(value ?? '', { size: 10.5, width: width - 22 })
    if (!lines.length) continue
    f.room(f.height(lines.length, { size: 10.5 }))
    const y = f.y
    f.one(k, { size: 10.5, color: SOFT, width: 22 }); f.y = y
    f.text(value!, { size: 10.5, x: f.left + 22, width: width - 22, after: 1 })
  }
  if (doc.getNumberOfPages() === 1) f.y = Math.max(f.y + 5, coverBottom)
  f.section('About', project.description)
  const palette = (project.palette ?? []).filter((c) => isHex(c.hex))
  if (palette.length) {
    f.heading('Palette', 42)
    const w = f.width / 6
    for (let i = 0; i < palette.length; i += 6) {
      f.room(34)
      palette.slice(i, i + 6).forEach((c, j) => {
        const x = f.left + j * w, rgb = [1, 3, 5].map((n) => parseInt(c.hex.slice(n, n + 2), 16)) as RGB
        doc.setFillColor(...rgb); doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.rect(x, f.y, w - 3, 17, 'FD')
        const y = f.y; f.y += 18.5
        f.one(c.name || 'Colour', { size: 8.5, weight: 'bold', x, width: w - 3 }); f.one(c.hex.toUpperCase(), { size: 8.5, color: SOFT, x, width: w - 3 }); f.y = y
      })
      f.y += 31
    }
  }
  if (looks.length) {
    f.heading('Line-up', 68)
    const w = f.width / 5, h = 44
    for (let i = 0; i < looks.length; i += 5) {
      f.room(h + 14)
      doc.setDrawColor(141, 146, 161); doc.setLineWidth(0.9); doc.line(f.left, f.y + 1, f.left + f.width, f.y + 1)
      looks.slice(i, i + 5).forEach((l, j) => {
        const x = f.left + j * w, p = pictures[i + j], s = p ? fitIn(p, w - 5, h - 5) : { w: (h - 5) * 0.75, h: h - 5 }, px = x + (w - s.w) / 2
        doc.setDrawColor(...SOFT); doc.setLineWidth(0.35); doc.line(x + w / 2, f.y + 1, x + w / 2, f.y + 4)
        if (p) doc.addImage(p.data, 'JPEG', px, f.y + 4, s.w, s.h, undefined, 'FAST'); else placeholder(doc, px, f.y + 4, s.w, s.h)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...INK)
        const lines = (doc.splitTextToSize(`${i + j + 1}. ${label(l, i + j)}`, w - 4) as string[]).slice(0, 2)
        doc.text(lines, x + w / 2, f.y + h + 3.5, { align: 'center' })
      })
      f.y += h + 14
    }
  }

  looks.forEach((look, i) => {
    f.running = ''; f.newPage()
    f.running = `Look ${i + 1}, ${label(look, i)}, continued`
    if (clean(look.name)) f.text(`Look ${i + 1}`, { size: 11, color: SOFT, after: 0.5 })
    f.text(label(look, i), { size: 24, font: 'times', weight: 'bold', color: WINE, leading: 1.15, after: 5 })
    f.room(90)
    const boxW = 84, boxH = 112, p = pictures[i], s = p ? fitIn(p, boxW, boxH) : { w: boxW, h: boxH }
    const startY = f.y, page = doc.getNumberOfPages()
    if (p) doc.addImage(p.data, 'JPEG', f.left, startY, s.w, s.h, undefined, 'FAST'); else placeholder(doc, f.left, startY, s.w, s.h)
    const x = f.left + s.w + 10, w = f.width - s.w - 10
    // Beside the picture while it fits; anything longer goes full width underneath.
    const below: [string, string][] = []
    for (const [title, body] of [['Garment', look.garment_type], ['Status', LOOK_STATUS[look.status]], ['Fabric', look.fabric], ['Description', look.description], ['Construction', look.construction]] as [string, string][]) {
      const lines = f.wrap(body, { width: w })
      if (!lines.length) continue
      if (below.length || w < 45 || f.y + f.height(lines.length) + 9 > startY + Math.max(s.h, 60)) { below.push([title, body]); continue }
      f.text(title, { size: 9, color: SOFT, x, width: w }); f.text(body, { x, width: w, after: 3.5 })
    }
    if (doc.getNumberOfPages() === page) f.y = Math.max(f.y, startY + s.h) + 8
    for (const [title, body] of below) f.section(title, body)
    const measures = (Array.isArray(look.measurements) ? look.measurements : []).filter((m) => m.name || m.value)
    if (measures.length) { f.table('Measurements', [{ title: 'Point of measure', share: 3 }, { title: 'Measurement', share: 1.4 }], measures.map((m) => [String(m.name ?? ''), String(m.value ?? '')])) }
    const cut = patternsFor(look, patterns)
    if (cut.length) { f.table('Patterns', [{ title: 'Pattern', share: 2 }, { title: 'Stage', share: 0.8 }, { title: 'Seam allowance', share: 1.1 }, { title: 'Pieces', share: 2.6 }], cut.map(patternRow)) }
    const uses = materialsFor(look, materials)
    if (uses.length) { f.table('Materials', [{ title: 'Material', share: 2.4 }, { title: 'Kind', share: 1 }, { title: 'Colour', share: 1.2 }, { title: 'Supplier', share: 1.6 }], uses.map((m) => [m.name, MATERIAL_KIND[m.kind], m.colour ?? '', m.supplier])) }
  })

  if (patterns.length || materials.length) {
    f.running = ''; f.newPage(); f.running = 'Patterns and materials, continued'
    f.text('Patterns and materials', { size: 24, font: 'times', weight: 'bold', color: WINE, after: 5 })
    if (patterns.length) { f.table('All patterns', [{ title: 'Pattern', share: 2 }, { title: 'Stage', share: 0.8 }, { title: 'Seam allowance', share: 1.1 }, { title: 'Pieces', share: 2.6 }], patterns.map(patternRow)) }
    if (materials.length) {
      const cash = (n: number) => `${currency} ${n.toLocaleString('en', { maximumFractionDigits: 2 })}`
      f.table('All materials', [{ title: 'Material', share: 2.2 }, { title: 'Kind', share: 0.9 }, { title: 'Amount', share: 1 }, { title: 'Status', share: 0.9 }, { title: 'Cost', share: 1.3, right: true }], [...materials.map((m) => [m.name, MATERIAL_KIND[m.kind], `${num(Number(m.quantity) || 0)} ${m.unit}`, MATERIAL_STATUS[m.status], cash(cost(m))]), ['Total', '', '', '', cash(materials.reduce((sum, m) => sum + cost(m), 0))]])
    }
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...SOFT)
    doc.text((doc.splitTextToSize(titleOf(project).replace(/\n/g, ' '), 130) as string[])[0], 18, 287)
    doc.text(`Page ${i} of ${pages}`, 192, 287, { align: 'right' })
  }
  save(doc, project, 'tech-pack')
  return { missing, dropped }
}
const patternRow = (p: Pattern) => [[p.pattern_no, p.title].filter(Boolean).join(' '), PATTERN_STAGE[p.stage] ?? '', `${num(Number(p.seam_allowance_mm) || 0, 1)} mm`, (Array.isArray(p.pieces_list) ? p.pieces_list : []).map((x) => `${x.name}, cut ${x.cut}${x.onFold ? ' on fold' : ''}`).join('\n')]

// ── Lookbook ────────────────────────────────────────────────────────────────
export async function lookbook({ project, looks }: PackData, progress: Progress): Promise<Outcome> {
  dropped = false
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true })
  const W = 297, H = 210, M = 16
  let missing = 0
  const cover = await picture(project.cover_path ?? looks.find((l) => l.image_path)?.image_path ?? null, 1800)
  if (project.cover_path && !cover) missing++
  const palette = (project.palette ?? []).filter((c) => isHex(c.hex)).slice(0, 6)
  let x = M + 8
  if (cover) { const s = fitIn(cover, 150, H - M * 2); doc.addImage(cover.data, 'JPEG', M, (H - s.h) / 2, s.w, s.h, undefined, 'FAST'); x = M + s.w + 16 }
  const f = new Flow(doc, x, M + 8)
  f.width = W - M - x; f.bottom = H - M
  const big: Style = { size: 40, font: 'times', weight: 'bold', color: WINE, leading: 1.08 }
  while (big.size! > 18 && f.height(f.wrap(titleOf(project), big).length, big) > 95) big.size! -= 2
  const small = [project.season, plural(looks.length, 'look')].filter((s): s is string => Boolean(clean(s)))
  f.y = Math.max(M + 8, H * 0.36)
  if (f.y + f.height(f.wrap(titleOf(project), big).length, big) > H - 60) f.y = M + 8
  f.text(titleOf(project), { ...big, after: 5 })
  for (const s of small) f.text(s, { size: 13, color: SOFT })
  palette.forEach((c, i) => { doc.setFillColor(...([1, 3, 5].map((n) => parseInt(c.hex.slice(n, n + 2), 16)) as RGB)); doc.rect(x + i * 13, H - M - 12, 11, 12, 'F') })

  for (const [i, look] of looks.entries()) {
    progress(i + 1, looks.length)
    const p = await picture(look.image_path, 2200)
    if (look.image_path && !p) missing++
    doc.addPage()
    const boxW = 180, boxH = H - M * 2, s = p ? fitIn(p, boxW, boxH) : { w: boxH * 0.75, h: boxH }
    if (p) doc.addImage(p.data, 'JPEG', M, (H - s.h) / 2, s.w, s.h, undefined, 'FAST'); else placeholder(doc, M, M, s.w, s.h)
    const left = M + s.w + 16, t = new Flow(doc, left, M)
    t.width = W - M - left; t.bottom = H - M
    const name: Style = { size: 30, font: 'times', weight: 'bold', color: WINE, leading: 1.1 }
    while (name.size! > 14 && t.height(t.wrap(label(look, i), name).length, name) > 80) name.size! -= 2
    t.text(String(i + 1), { size: 54, font: 'times', color: LINE, leading: 1.05, after: 4 })
    t.text(label(look, i), { ...name, after: 5 })
    if (look.fabric) t.text(look.fabric, { size: 11, color: SOFT, after: 4 })
    // A long description carries on to a full-width page of its own instead of squeezing beside the next picture.
    const body: Style = { size: 11, leading: 1.5 }, lines = t.wrap(look.description, body)
    const fits = Math.max(0, Math.floor((t.bottom - t.y) / t.height(1, body)))
    if (lines.length <= fits) t.text(look.description, body)
    else {
      doc.addPage()
      const more = new Flow(doc, 50, M + 8); more.bottom = H - M; more.running = `${label(look, i)}, continued`
      more.text(label(look, i), { ...name, size: 24, after: 5 }); more.text(look.description, body)
    }
  }
  save(doc, project, 'lookbook')
  return { missing, dropped }
}

// The printable pattern sheet: A4, wrapped and paginated by hand because jsPDF does neither.
import type { jsPDF } from 'jspdf'
import { PATTERN_STAGE } from '@/lib/constants'
import { formatDay, inchFraction, num, plural, slugify, today } from '@/lib/format'
import { loadBitmap, privateUrl } from '@/lib/images'
import { drawLine, graphemes, printable, wrap } from '@/lib/pdfText'
import type { Pattern } from '@/lib/types'
import { fraction } from '@/pages/fit/measure'
import { cutCount, grade, safeChart, safePieces, totalCut } from './grade'

const W = 210, H = 297, M = 16, FOOT = 14, LINE = 1.28, PT = 0.3528
const WINE = [122, 12, 38] as const

class Sheet {
  y = M
  lost = 0
  readonly doc: jsPDF
  constructor(doc: jsPDF) { this.doc = doc }
  clean(s: string | null | undefined) { const r = printable(s, '?'); this.lost += r.lost; return r.text }
  font(size: number, bold = false, serif = false) { this.doc.setFont(serif ? 'times' : 'helvetica', bold ? 'bold' : 'normal'); this.doc.setFontSize(size) }
  /** Starts a new page when `h` mm doesn't fit. */
  need(h: number) { if (this.y + h <= H - M - FOOT) return false; this.doc.addPage(); this.y = M; return true }
  lines(s: string, width: number) { return wrap(this.doc, s, width) }
  text(s: string | null | undefined, { size = 10, bold = false, serif = false, x = M, width = W - 2 * M, gap = 0 } = {}) {
    this.font(size, bold, serif)
    const step = size * PT * LINE
    for (const line of this.lines(this.clean(s), width)) { if (this.need(step)) this.font(size, bold, serif); drawLine(this.doc, line, x, this.y + size * PT); this.y += step }
    this.y += gap
  }
  heading(s: string) { this.need(24); this.y += 4; this.text(s, { size: 14, bold: true, serif: true, gap: 1.5 }) }
  /** Cells wrap; a row taller than the page carries on over the break; the header repeats. */
  table(head: string[], rows: string[][], widths: number[]) {
    const size = 9, step = size * PT * LINE, pad = 1.6
    const header = () => {
      this.font(size, true)
      const cells = head.map((c, i) => this.lines(this.clean(c), widths[i] - 2 * pad)), h = Math.max(1, ...cells.map((c) => c.length)) * step + 2 * pad
      this.doc.setFillColor(236, 239, 243); this.doc.rect(M, this.y, widths.reduce((a, b) => a + b, 0), h, 'F')
      let x = M
      cells.forEach((c, i) => { c.forEach((l, n) => drawLine(this.doc, l, x + pad, this.y + pad + size * PT + n * step)); x += widths[i] })
      this.y += h
    }
    this.need(20); header()
    for (const row of rows) {
      this.font(size)
      const cells = row.map((c, i) => this.lines(this.clean(c), widths[i] - 2 * pad)), total = Math.max(1, ...cells.map((c) => c.length))
      for (let from = 0; from < total;) {
        const space = H - M - FOOT - this.y - 2 * pad
        // Keep a normal row whole; only split one that could never fit on a page.
        const fits = Math.floor(space / step), left = total - from
        if (fits < 1 || (fits < left && left * step < 120)) { this.doc.addPage(); this.y = M; header(); this.font(size); continue }
        const take = Math.min(fits, left)
        let x = M
        cells.forEach((c, i) => { c.slice(from, from + take).forEach((l, n) => drawLine(this.doc, l, x + pad, this.y + pad + size * PT + n * step)); x += widths[i] })
        this.y += take * step + 2 * pad; from += take
        this.doc.setDrawColor(190, 188, 198); this.doc.setLineWidth(0.2); this.doc.line(M, this.y, x, this.y)
      }
    }
    this.y += 3
  }
}

async function picture(path: string | null): Promise<{ data: string; w: number; h: number } | null> {
  if (!path) return null
  try {
    const url = await privateUrl(path)
    if (!url) return null
    const img = await loadBitmap(url), k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height)
    return { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height }
  } catch { return null }
}

/** Downloads the sheet. Resolves to how many letters couldn't be printed. */
export async function savePatternSheet(p: Pattern, collection: string | null): Promise<number> {
  const [{ jsPDF }, pic] = await Promise.all([import('jspdf'), picture(p.image_path)])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), s = new Sheet(doc)
  const chart = safeChart(p.size_chart), pieces = safePieces(p.pieces_list), seam = Number(p.seam_allowance_mm) || 0
  doc.setFillColor(...WINE); doc.rect(0, 0, W, 4, 'F')

  // The picture sits top right; text beside it is kept narrow until it has passed the picture.
  const box = 52, side = pic ? W - 2 * M - box - 6 : W - 2 * M
  let picBottom = 0
  if (pic) { const k = Math.min(box / pic.w, 66 / pic.h); doc.addImage(pic.data, 'JPEG', W - M - pic.w * k, M, pic.w * k, pic.h * k); picBottom = M + pic.h * k + 4 }
  if (p.pattern_no) s.text(p.pattern_no, { size: 26, bold: true, width: side })
  s.text(p.title, { size: 20, bold: true, serif: true, width: side, gap: 2 })
  const facts: [string, string | null][] = [['Stage', PATTERN_STAGE[p.stage] ?? null], ['Category', p.category], ['Collection', collection], ['Main fabric', p.fabric], ['Notions', p.notions], ['Seam allowance', `${num(seam)} mm${chart?.unit === 'in' && seam ? ` (${inchFraction(seam / 10)})` : ''}`]]
  for (const [label, value] of facts) if (value?.trim()) { const at = s.y; s.text(label, { size: 9, width: 32 }); s.y = at; s.text(value, { size: 10, bold: true, x: M + 32, width: side - 32, gap: 0.8 }) }
  if (doc.getNumberOfPages() === 1) s.y = Math.max(s.y, picBottom)

  if (p.description?.trim()) { s.heading('Description'); s.text(p.description, { gap: 2 }) }
  if (p.measurements?.trim()) { s.heading('Measurement notes'); s.text(p.measurements, { gap: 2 }) }
  if (pieces.length) {
    s.heading(`Pieces: ${plural(totalCut(pieces), 'piece')} to cut`)
    s.table(['Piece', 'Cut', 'Fabric', 'Notes'], pieces.map((x, i) => [x.name || `Piece ${i + 1}`, `${cutCount(x.cut)}${x.onFold ? ' on fold' : ''}`, x.fabric, x.notes]), [50, 24, 34, 70])
  }
  if (chart?.rows.length) {
    const values = grade(chart), f = (n: number) => (chart.unit === 'in' ? fraction(n) : num(n)), PER = 8
    s.heading(`Size chart in ${chart.unit === 'in' ? 'inches' : 'centimetres'}`)
    // Eight sizes fit across the page; longer runs carry on in a second table.
    for (let from = 0; from < chart.sizes.length; from += PER) {
      const sizes = chart.sizes.slice(from, from + PER), w = Math.min(20, 116 / sizes.length)
      s.table(['Measurement', 'Step', ...sizes.map((n) => (n === chart.base ? `${n} (base)` : n))], chart.rows.map((r, i) => [r.name || `Row ${i + 1}`, f(r.step), ...values[i].slice(from, from + PER).map(f)]), [46, 16, ...sizes.map(() => w)])
    }
  }
  const pages = doc.getNumberOfPages(), foot = `${graphemes(printable(p.title, '?').text).slice(0, 80).join('')}, printed ${formatDay(today(), { year: true })}`
  for (let i = 1; i <= pages; i++) { doc.setPage(i); s.font(8); drawLine(doc, foot, M, H - M + 4); doc.text(`Page ${i} of ${pages}`, W - M, H - M + 4, { align: 'right' }) }
  doc.save(`${slugify([p.pattern_no, p.title].filter(Boolean).join(' ')) || 'pattern'}.pdf`)
  return s.lost
}

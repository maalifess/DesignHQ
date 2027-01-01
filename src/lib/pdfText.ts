// Text for the PDFs. jsPDF's built-in fonts only hold Western European letters, so a word with anything else
// in it (✓, an emoji, the ř in Dvořák) is drawn by the browser and placed in the line as a sharp picture.
import type { jsPDF } from 'jspdf'

const SWAP: Record<string, string> = { '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-', '…': '...', '•': '-', '′': "'", '″': '"', '⁄': '/', '→': '->', '≈': '~', '≤': '<=', '≥': '>=', '™': '(TM)', '\t': '  ' }
const IN_FONT = /^[\n -~¡-¬®-ÿ]*$/, EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u
/** Latin letters, and the symbols and marks that belong to no one script. */
const ENGLISH = /[\p{scx=Latin}\p{scx=Common}\p{scx=Inherited}]/u
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
/** Characters as a reader counts them, so an emoji made of several parts stays whole. */
export const graphemes = (s: string) => Array.from(segmenter.segment(s), (x) => x.segment)

/** What the font prints for this, or null when it has nothing like it. */
function typed(s: string): string | null {
  if (SWAP[s] !== undefined) return SWAP[s]
  if (IN_FONT.test(s)) return s
  const near = s.normalize('NFKC')
  return IN_FONT.test(near) ? near : null
}
/** Text ready to wrap and draw. Letters of other scripts become `gap`; `lost` counts them. */
export function printable(text: string | null | undefined, gap = ''): { text: string; lost: number } {
  const s = (text ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
  if (IN_FONT.test(s)) return { text: s, lost: 0 }
  let lost = 0
  // A fraction needs a space after a whole number, or 25⅛ would read as 251/8.
  const spaced = s.replace(/€ ?/g, 'EUR ').replace(/[₨₹] ?/g, 'Rs ').replace(/(\d?)([⅐-⅞↉])/g, (_, n: string, f: string) => `${n && `${n} `}${f.normalize('NFKD').replace('⁄', '/')}`)
  const out = graphemes(spaced).map((g) => {
    const bare = g.replace(/[\ufe0e\ufe0f]/g, '')
    if (EMOJI.test(bare) && typed(bare) === null) return g
    return [...bare].map((c) => {
      const t = typed(c)
      if (t !== null) return t
      if (/[\p{Cc}\p{Cf}]/u.test(c)) return ''
      if (/\s/.test(c)) return ' '
      if (ENGLISH.test(c)) return c
      if (/\p{M}/u.test(c)) return ''
      lost++
      return gap
    }).join('')
  }).join('')
  return { text: out, lost }
}

/** True when printable text has something the font can't show. */
export const needsDrawing = (text: string) => /[^\n -ÿ]/.test(text)
/** The line in turns: type, then a word to draw, then type again. */
const runs = (line: string) => line.split(/(\S*[^\n -ÿ]\S*)/)

// ── Drawing ─────────────────────────────────────────────────────────────────
const DPI = 300
let canvas: HTMLCanvasElement | undefined
/** The canvas pen, set to the document's own font and size. */
function pen(doc: jsPDF) {
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')!, { fontName, fontStyle } = doc.getFont()
  ctx.font = `${fontStyle} ${(doc.getFontSize() * DPI) / 72}px ${fontName === 'times' ? '"Times New Roman", Times, serif' : 'Helvetica, Arial, sans-serif'}`
  return ctx
}
/** One canvas pixel in the document's unit. */
const pixel = (doc: jsPDF) => 72 / DPI / doc.internal.scaleFactor

interface Drawn { key: string; data: string; left: number; up: number; w: number; h: number }
const pictures = new WeakMap<jsPDF, Map<string, Drawn>>()
function draw(doc: jsPDF, word: string): Drawn {
  const colour = doc.getTextColor(), key = `${pen(doc).font} ${colour} ${word}`
  const made = pictures.get(doc) ?? new Map<string, Drawn>()
  pictures.set(doc, made)
  let p = made.get(key)
  if (!p) {
    const m = pen(doc).measureText(word), left = Math.ceil(m.actualBoundingBoxLeft) + 1, up = Math.ceil(m.actualBoundingBoxAscent) + 1
    const w = Math.max(1, left + Math.ceil(m.actualBoundingBoxRight) + 1), h = Math.max(1, up + Math.ceil(m.actualBoundingBoxDescent) + 1)
    canvas!.width = w; canvas!.height = h // this also clears the pen
    const ctx = pen(doc)
    ctx.fillStyle = colour; ctx.fillText(word, left, up)
    p = { key, data: canvas!.toDataURL('image/png'), left, up, w, h }
    made.set(key, p)
  }
  return p
}

/** jsPDF's own getTextWidth counts kerning that it then doesn't draw, which would put the next picture too close. */
const runWidth = (doc: jsPDF, run: string, drawn: boolean) => !run ? 0 : drawn ? pen(doc).measureText(run).width * pixel(doc) : (doc.getStringUnitWidth(run, { doKerning: false }) * doc.getFontSize()) / doc.internal.scaleFactor

// These four work on printable text, in the document's current font, size and colour.
export function textWidth(doc: jsPDF, line: string): number {
  if (!needsDrawing(line)) return doc.getTextWidth(line)
  return runs(line).reduce((sum, run, i) => sum + runWidth(doc, run, i % 2 === 1), 0)
}
export function wrap(doc: jsPDF, text: string, width: number): string[] {
  if (!text) return []
  if (!needsDrawing(text)) return doc.splitTextToSize(text, width) as string[]
  return text.split('\n').flatMap((paragraph) => {
    if (!needsDrawing(paragraph)) return doc.splitTextToSize(paragraph, width) as string[]
    const lines: string[] = []
    let line: string | null = null
    for (const word of paragraph.split(' ')) {
      const next: string = line === null ? word : `${line} ${word}`
      if (textWidth(doc, next) <= width) { line = next; continue }
      if (line !== null) lines.push(line)
      // A word wider than the column carries on underneath.
      line = ''
      for (const g of graphemes(word)) { if (line && textWidth(doc, line + g) > width) { lines.push(line); line = '' } line += g }
    }
    return [...lines, line ?? '']
  })
}
/** One line, cut short with dots if it is too long. */
export function shorten(doc: jsPDF, line: string, width: number): string {
  if (textWidth(doc, line) <= width) return line
  const left = graphemes(line)
  while (left.length && textWidth(doc, `${left.join('')}...`) > width) left.pop()
  return `${left.join('').trimEnd()}...`
}
/** Draws one line with its baseline at `y`. */
export function drawLine(doc: jsPDF, line: string, x: number, y: number, { align = 'left' }: { align?: 'left' | 'center' | 'right' } = {}) {
  if (!needsDrawing(line)) { doc.text(line, x, y, align === 'left' ? undefined : { align }); return }
  const px = pixel(doc)
  let at = x - textWidth(doc, line) * { left: 0, center: 0.5, right: 1 }[align]
  runs(line).forEach((run, i) => {
    if (i % 2) { const p = draw(doc, run); doc.addImage(p.data, 'PNG', at - p.left * px, y - p.up * px, p.w * px, p.h * px, p.key, 'FAST') }
    else {
      // Word by word, because jsPDF rounds letter widths and the error would add up before the next picture.
      let x = at
      for (const word of run.match(/\s*\S+\s*/g) ?? []) { doc.text(word, x, y); x += runWidth(doc, word, false) }
    }
    at += runWidth(doc, run, i % 2 === 1)
  })
}

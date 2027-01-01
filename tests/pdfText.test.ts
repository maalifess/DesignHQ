// Text in the PDFs: what prints as it is, what is drawn as a picture, and what is left out.
import { jsPDF } from 'jspdf'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawLine, graphemes, needsDrawing, printable, textWidth, wrap } from '../src/lib/pdfText'

const print = (s: string) => printable(s).text
describe('what the PDF font can print', () => {
  it('leaves plain English alone', () => {
    const s = "Cut 2 on the fold, 74½ cm.\nDon't stretch: café, Zoë, 45°, £5"
    expect(printable(s)).toEqual({ text: s, lost: 0 }); expect(needsDrawing(s)).toBe(false)
    expect(printable(null)).toEqual({ text: '', lost: 0 })
  })
  it('swaps lookalikes', () => {
    expect(print('Café “A” – it’s… 2‑way')).toBe('Café "A" - it\'s... 2-way')
    expect(print('Cut → sew, ≤ 2 cm, ≈ 3')).toBe('Cut -> sew, <= 2 cm, ~ 3')
    expect(print('₨500, ₹ 500, €40')).toBe('Rs 500, Rs 500, EUR 40')
    expect(print('ﬁt, ３ ㎝, a\u00a0b\r\nc')).toBe('fit, 3 cm, a b\nc')
  })
  it('never runs a fraction into the number before it', () => {
    expect(['25⅛', '1⅜ in', '25⅓', '⅝', '3 ⅞'].map(print)).toEqual(['25 1/8', '1 3/8 in', '25 1/3', '5/8', '3 7/8'])
  })
  it('keeps symbols, emoji and accented names for drawing', () => {
    for (const s of ['✓ Done', '★', 'Dvořák', 'Łódź', 'Şalwar', '🌸', '❤️', '👩‍🎨', '👍🏽', '🇵🇰', '1️⃣']) { expect(printable(s)).toEqual({ text: s, lost: 0 }); expect(needsDrawing(s)).toBe(true) }
    expect(print('©️ ™️')).toBe('© (TM)')
  })
  it('leaves other scripts out and counts them', () => {
    expect(printable('Kameez قمیض 42 cm')).toEqual({ text: 'Kameez  42 cm', lost: 4 })
    expect(printable('قمیض', '?')).toEqual({ text: '????', lost: 4 })
    expect(printable('कमीज़').lost).toBeGreaterThan(0); expect(printable('٤٢؟').lost).toBe(3); expect(needsDrawing(print('कमीज़ ٤٢؟'))).toBe(false)
    expect(printable('a\u200bb\u0007').text).toBe('ab'); expect(printable('\ue000').lost).toBe(1)
  })
})

describe('lines that mix type and pictures', () => {
  // Every drawn character is as wide as half the type size, which is all wrapping needs to know.
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC'
  let drew: string[] = []
  beforeEach(() => {
    drew = []
    const ctx = { font: '', fillStyle: '', measureText(s: string) { const size = Number(/([\d.]+)px/.exec(this.font)![1]); return { width: graphemes(s).length * size / 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 } }, fillText: (s: string) => drew.push(s) }
    const canvas = { width: 0, height: 0, getContext: () => ctx, toDataURL: () => PNG }
    vi.stubGlobal('document', { createElement: () => canvas })
  })
  afterEach(() => vi.unstubAllGlobals())
  const make = () => { const doc = new jsPDF({ unit: 'mm', format: 'a4' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); return doc }

  it('wraps plain text exactly as jsPDF does', () => {
    const doc = make(), s = 'Cut two fronts on the fold, then ease the sleeve head.\n\nPress. '.repeat(5)
    expect(wrap(doc, s, 50)).toEqual(doc.splitTextToSize(s, 50)); expect(wrap(doc, '', 50)).toEqual([])
  })
  it('wraps mixed text inside the width and loses nothing', () => {
    const doc = make(), s = 'Cut ✓ two fronts on the fold ★★★ then ease the sleeve by Dvořák into place '.repeat(4).trim(), lines = wrap(doc, s, 50)
    expect(lines.length).toBeGreaterThan(4); expect(lines.join(' ')).toBe(s)
    for (const l of lines) expect(textWidth(doc, l)).toBeLessThanOrEqual(50)
    expect(wrap(doc, 'One ✓\n\nTwo', 50)).toEqual(['One ✓', '', 'Two'])
  })
  it('breaks a long word without splitting an emoji', () => {
    const doc = make(), s = '👩‍🎨'.repeat(60), lines = wrap(doc, s, 50)
    expect(lines.length).toBeGreaterThan(1); expect(lines.join('')).toBe(s)
    for (const l of lines) { expect(l.startsWith('👩')).toBe(true); expect(textWidth(doc, l)).toBeLessThanOrEqual(50) }
  })
  it('draws only the words that need it, and reuses a repeated one', () => {
    const doc = make(), text = vi.spyOn(doc, 'text'), image = vi.spyOn(doc, 'addImage')
    drawLine(doc, 'Plain line', 10, 20); expect(image).not.toHaveBeenCalled()
    text.mockClear()
    for (const y of [30, 40]) drawLine(doc, 'Cut two ✓ by Dvořák now', 10, y)
    expect(text.mock.calls.slice(0, 4).map((c) => c[0])).toEqual(['Cut ', 'two ', ' by ', ' now'])
    expect(drew).toEqual(['✓', 'Dvořák']); expect(image).toHaveBeenCalledTimes(4)
    expect(doc.output().match(/\/Subtype \/Image/g)!.length).toBeLessThanOrEqual(4) // two pictures, each with its see-through mask
  })
  it('leaves the whole space before a picture', () => {
    const doc = make(), image = vi.spyOn(doc, 'addImage'), run = 'Press. To. Toile done. ' // pairs that jsPDF measures closer together than it draws them
    const drawnWidth = [...run].reduce((sum, c) => sum + doc.getTextWidth(c), 0), pixel = 25.4 / 300
    expect(doc.getTextWidth(run)).toBeLessThan(drawnWidth - 0.1)
    drawLine(doc, `${run}✓`, 10, 20); expect(image.mock.calls[0][2]).toBeCloseTo(10 + drawnWidth - pixel, 5)
  })
  it('lines up to the right and the centre', () => {
    const doc = make(), text = vi.spyOn(doc, 'text'), w = textWidth(doc, 'Cut ✓')
    drawLine(doc, 'Cut ✓', 100, 20, { align: 'right' }); drawLine(doc, 'Cut ✓', 100, 20, { align: 'center' })
    expect(text.mock.calls[0][1]).toBeCloseTo(100 - w); expect(text.mock.calls[1][1]).toBeCloseTo(100 - w / 2)
  })
})

// All calculator maths. Pure functions with no app imports, so tests can load them directly.
// Lengths are in centimetres unless a name says otherwise. A result of { error } is a sentence to show her.
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const no = (error: string): Result<never> => ({ ok: false, error })

export const MAX_CM = 100_000
const positive = (n: number) => Number.isFinite(n) && n > 0 && n <= MAX_CM
const notNegative = (n: number) => Number.isFinite(n) && n >= 0 && n <= MAX_CM
/** Rounds up, ignoring the tiny errors that division leaves behind (3.0000000001 is 3). */
const ceil = (n: number) => Math.ceil(n - 1e-9)

/** Reads "25.5", "25,5", "1,500", "1,50,000", "25 1/2" or "1/2". Returns NaN for anything else, including empty text. */
export function parseAmount(text: string): number {
  const raw = text.trim()
  const t = /^[1-9]\d{0,2}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(raw) ? raw.replaceAll(',', '') : raw.replace(',', '.')
  const m = /^(?:(\d+(?:\.\d*)?|\.\d+)|(?:(\d+)[ -]+)?(\d+)\s*\/\s*(\d+))$/.exec(t)
  if (!m) return NaN
  if (m[1] !== undefined) return Number(m[1])
  const bottom = Number(m[4])
  return bottom ? Number(m[2] ?? 0) + Number(m[3]) / bottom : NaN
}

// ── Circle skirt ────────────────────────────────────────────────────────────
export type Fraction = 1 | 0.75 | 0.5 | 0.25
export interface SkirtLay { pieces: number; piece: 'whole' | 'half' | 'quarter'; fabricLength: number }
export interface Skirt { radius: number; waistCut: number; hemCut: number; hemRound: number; lay: SkirtLay | null; longestThatFits: number }
export function circleSkirt(i: { waist: number; length: number; fraction: Fraction; seam: number; hem: number; fabricWidth: number }): Result<Skirt> {
  if (!positive(i.waist)) return no('Enter a waist measurement above zero.')
  if (!positive(i.length)) return no('Enter a skirt length above zero.')
  if (!notNegative(i.seam) || !notNegative(i.hem)) return no('Seam and hem allowances cannot be below zero.')
  if (!positive(i.fabricWidth)) return no('Enter a fabric width above zero.')
  const radius = i.waist / (2 * Math.PI * i.fraction)
  if (i.seam >= radius) return no('The seam allowance is wider than the waist circle. Use a smaller allowance.')
  const R = radius + i.length + i.hem, side = R + i.seam, W = i.fabricWidth + 1e-9
  let lay: SkirtLay | null = null
  if (i.fraction >= 0.75 && W >= 2 * R) lay = { pieces: 1, piece: 'whole', fabricLength: 2 * R }
  else if (i.fraction === 1 && W >= side) lay = { pieces: 2, piece: 'half', fabricLength: 4 * R }
  else if (i.fraction === 0.75 && W >= side) lay = { pieces: 3, piece: 'quarter', fabricLength: Math.ceil(3 / Math.floor(W / side)) * side }
  else if (i.fraction === 0.5 && W >= side) lay = { pieces: 1, piece: 'whole', fabricLength: W >= 2 * R ? side : 2 * R }
  else if (i.fraction === 0.25 && W >= side) lay = { pieces: 1, piece: 'whole', fabricLength: side }
  return ok({ radius, waistCut: radius - i.seam, hemCut: R, hemRound: 2 * Math.PI * i.fraction * (radius + i.length), lay, longestThatFits: Math.max(0, i.fabricWidth - i.seam - radius - i.hem) })
}

// ── Gathers and pleats ──────────────────────────────────────────────────────
export interface Gathers { flat: number; cut: number; widths: number }
export function gathers(i: { finished: number; ratio: number; seam: number; fabricWidth: number }): Result<Gathers> {
  if (!positive(i.finished)) return no('Enter a finished width above zero.')
  if (!Number.isFinite(i.ratio) || i.ratio < 1 || i.ratio > 10) return no('Fullness should be between 1 (flat) and 10 times.')
  if (!notNegative(i.seam)) return no('The seam allowance cannot be below zero.')
  if (!positive(i.fabricWidth) || i.fabricWidth <= 2 * i.seam) return no('The fabric must be wider than its two seam allowances.')
  const flat = i.finished * i.ratio
  // Every joined width loses a seam allowance on both sides.
  const widths = ceil(flat / (i.fabricWidth - 2 * i.seam))
  return ok({ flat, cut: flat + widths * 2 * i.seam, widths })
}
export type PleatKind = 'knife' | 'box'
export interface Pleats { spacing: number; takeUp: number; flat: number; cut: number; fullness: number; overlap: boolean }
export function pleats(i: { finished: number; kind: PleatKind; count: number; depth: number; seam: number }): Result<Pleats> {
  if (!positive(i.finished)) return no('Enter a finished width above zero.')
  if (!Number.isInteger(i.count) || i.count < 1 || i.count > 500) return no('Enter a whole number of pleats from 1 to 500.')
  if (!positive(i.depth)) return no('Enter a pleat depth above zero.')
  if (!notNegative(i.seam)) return no('The seam allowance cannot be below zero.')
  const spacing = i.finished / i.count
  const takeUp = i.depth * (i.kind === 'knife' ? 2 : 4)
  const flat = i.finished + i.count * takeUp
  return ok({ spacing, takeUp, flat, cut: flat + 2 * i.seam, fullness: flat / i.finished, overlap: i.depth > (i.kind === 'knife' ? spacing : spacing / 2) + 1e-9 })
}

// ── Fabric lay ──────────────────────────────────────────────────────────────
export interface LayPiece { name: string; w: number; h: number; quantity: number; rotate: boolean }
export interface Placed { piece: number; x: number; y: number; w: number; h: number; turned: boolean }
export interface Lay { placed: Placed[]; length: number; buy: number; used: number; tooWide: number[] }
export const MAX_LAY_PIECES = 400
/** Rows of pieces across the width, tallest first. A quick, honest estimate rather than the tightest possible lay. */
export function fabricLay(pieces: LayPiece[], fabricWidth: number, shrinkPercent: number): Result<Lay> {
  if (!positive(fabricWidth)) return no('Enter a fabric width above zero.')
  if (!Number.isFinite(shrinkPercent) || shrinkPercent < 0 || shrinkPercent > 50) return no('Shrinkage should be between 0 and 50%.')
  if (!pieces.length) return no('Add a piece to see the lay.')
  for (const p of pieces) {
    const name = p.name.trim() || 'Each piece'
    if (!positive(p.w) || !positive(p.h)) return no(`${name} needs a width and length above zero.`)
    if (!Number.isInteger(p.quantity) || p.quantity < 1) return no(`${name} needs a whole number to cut.`)
  }
  if (pieces.reduce((n, p) => n + p.quantity, 0) > MAX_LAY_PIECES) return no(`That is more than ${MAX_LAY_PIECES} pieces. Try a smaller batch.`)
  const W = fabricWidth + 1e-9
  const tooWide = pieces.flatMap((p, i) => (p.w > W && !(p.rotate && p.h <= W) ? [i] : []))
  const fits = pieces.flatMap((p, piece) => (tooWide.includes(piece) ? [] : [{ ...p, piece }]))
  if (!fits.length) return ok({ placed: [], length: 0, buy: 0, used: 0, tooWide })

  const pack = (turn: (p: LayPiece) => boolean) => {
    const items = fits.flatMap((p) => {
      const turned = p.rotate && (p.w > W || (p.h <= W && turn(p)))
      return Array.from({ length: p.quantity }, () => ({ piece: p.piece, turned, w: turned ? p.h : p.w, h: turned ? p.w : p.h }))
    }).sort((a, b) => b.h - a.h || b.w - a.w)
    const rows: { y: number; x: number }[] = []
    let length = 0
    const placed = items.map((it): Placed => {
      let row = rows.find((r) => r.x + it.w <= W)
      if (!row) { row = { y: length, x: 0 }; rows.push(row); length += it.h }
      const at = { ...it, x: row.x, y: row.y }
      row.x += it.w
      return at
    })
    return { placed, length }
  }
  const best = [() => false, (p: LayPiece) => p.w > p.h, (p: LayPiece) => p.h > p.w].map(pack).reduce((a, b) => (b.length < a.length - 1e-9 ? b : a))
  const area = best.placed.reduce((sum, p) => sum + p.w * p.h, 0)
  return ok({ ...best, buy: best.length / (1 - shrinkPercent / 100), used: area / (best.length * fabricWidth), tooWide })
}
/** Rounds a length up to what a shop will cut: 10 cm steps, or eighths of a yard (4.5 in). */
export const shopLength = (cm: number, unit: 'cm' | 'in') => { const step = unit === 'cm' ? 10 : 11.43; return ceil(cm / step) * step }

// ── Garment price. Money is handled in hundredths so sums stay exact. ────────
export const toCents = (amount: number) => (Number.isFinite(amount) ? Math.round(Number((amount * 100).toPrecision(15))) : 0)
/** quantity × unit cost, rounded once to the nearest hundredth. Quantities have at most three decimals. */
export const lineCents = (quantity: number, unitCost: number) => {
  const q = Math.round(Number((Number(quantity) * 1000).toPrecision(15)))
  const c = toCents(Number(unitCost))
  return Number.isFinite(q) ? Math.round((q * c) / 1000) : 0
}
export interface Price { materials: number; labour: number; overheads: number; cost: number; profit: number; wholesale: number; retail: number }
/** Everything in the result is in hundredths of her currency, for one garment. */
export function garmentPrice(i: { materials: number; hours: number; rate: number; overheads: number; profit: number; retailTimes: number; garments: number }): Result<Price> {
  const money = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1e10
  if (!money(i.materials)) return no('Enter a materials cost of zero or more.')
  if (!Number.isFinite(i.hours) || i.hours < 0 || i.hours > 100_000) return no('Enter hours of zero or more.')
  if (!money(i.rate)) return no('Enter an hourly rate of zero or more.')
  if (!Number.isFinite(i.overheads) || i.overheads < 0 || i.overheads > 1000) return no('Overheads should be between 0 and 1000%.')
  if (!Number.isFinite(i.profit) || i.profit < 0 || i.profit > 1000) return no('Profit should be between 0 and 1000%.')
  if (!Number.isFinite(i.retailTimes) || i.retailTimes < 1 || i.retailTimes > 20) return no('The retail multiple should be between 1 and 20.')
  if (!Number.isInteger(i.garments) || i.garments < 1 || i.garments > 100_000) return no('Enter a whole number of garments, 1 or more.')
  const materials = Math.round(toCents(i.materials) / i.garments)
  const labour = Math.round((i.hours * toCents(i.rate)) / i.garments)
  const overheads = Math.round(((materials + labour) * i.overheads) / 100)
  const cost = materials + labour + overheads
  const profit = Math.round((cost * i.profit) / 100)
  const wholesale = cost + profit
  return ok({ materials, labour, overheads, cost, profit, wholesale, retail: Math.round(wholesale * i.retailTimes) })
}

// ── Converter ───────────────────────────────────────────────────────────────
export type LengthUnit = 'mm' | 'cm' | 'm' | 'in' | 'yd'
export const CM_IN: Record<LengthUnit, number> = { mm: 0.1, cm: 1, m: 100, in: 2.54, yd: 91.44 }
export const convertLength = (n: number, from: LengthUnit, to: LengthUnit) => (n * CM_IN[from]) / CM_IN[to]
/** 11.5 → "11 1/2", to the nearest sixteenth unless told otherwise. */
export function fraction(inches: number, parts = 16): string {
  if (!Number.isFinite(inches) || inches < 0) return ''
  let top = Math.round(inches * parts), bottom = parts
  const whole = Math.floor(top / parts)
  top -= whole * parts
  while (top && top % 2 === 0) { top /= 2; bottom /= 2 }
  return top ? `${whole ? `${whole} ` : ''}${top}/${bottom}` : String(whole)
}
/** Grams per square metre in one ounce per square yard: 28.349523125 / 0.83612736. */
export const GSM_PER_OZ = 28.349523125 / 0.83612736

// ── Buttons ─────────────────────────────────────────────────────────────────
export interface Buttons { spacing: number; positions: number[] }
export function buttonSpacing(i: { opening: number; first: number; last: number; count: number }): Result<Buttons> {
  if (!positive(i.opening)) return no('Enter an opening length above zero.')
  if (!notNegative(i.first) || !notNegative(i.last)) return no('Distances from the edges cannot be below zero.')
  if (!Number.isInteger(i.count) || i.count < 1 || i.count > 100) return no('Enter a whole number of buttons from 1 to 100.')
  const span = i.opening - i.first - i.last
  if (span < 0) return no('The first and last buttons cross over. Make the edge distances smaller.')
  if (i.count === 1) return ok({ spacing: 0, positions: [i.first] })
  if (span === 0) return no('There is no room between the first and last buttons.')
  const spacing = span / (i.count - 1)
  return ok({ spacing, positions: Array.from({ length: i.count }, (_, n) => i.first + n * spacing) })
}

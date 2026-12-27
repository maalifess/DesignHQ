// Reading and showing measurements. No '@' imports here so the unit tests can load it directly.
import { CM_PER_IN, num } from '../../lib/format'

export type Unit = 'cm' | 'in'
const GLYPHS: Record<string, string> = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }
const round = (n: number, digits: number) => Number(n.toFixed(digits))
/** Longest single body measurement we believe, in cm. Catches 880 typed for 88.0. */
export const MAX_CM = 300

/** "25", "25.25", "25,25", "25 1/4", "25-1/4", "1/4", "25¼". Null when it isn't a number. */
export function parseNumber(text: string): number | null {
  const s = text.replace(/[¼½¾⅛⅜⅝⅞]/g, (g) => ` ${GLYPHS[g]}`).replace(/[−–—]/g, '-').replace(/⁄/g, '/').replace(/\s+/g, ' ').trim()
  const f = /^([+-])?\s?(?:(\d+)[ -]+)?(\d+)\s?\/\s?(\d+)$/.exec(s)
  if (f) return Number(f[4]) === 0 ? null : (f[1] === '-' ? -1 : 1) * (Number(f[2] ?? 0) + Number(f[3]) / Number(f[4]))
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return null
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export type Parsed = { ok: true; cm: number | null } | { ok: false; message: string }
/** Reads what she typed as a body measurement in cm. Empty clears it. A typed unit ("64 cm", 25") wins over the page's unit. */
export function parseMeasure(text: string, unit: Unit): Parsed {
  const s = text.trim()
  if (!s) return { ok: true, cm: null }
  const suffix = /(mm|cm|inches|inch|in|"|″|”|'')\.?$/i.exec(s)
  const kind = suffix ? suffix[1].toLowerCase() : unit
  const n = parseNumber(suffix ? s.slice(0, suffix.index) : s)
  if (n === null) return { ok: false, message: unit === 'in' ? 'Use a number such as 25 1/4 or 25.25' : 'Use a number such as 64.5' }
  const cm = kind === 'cm' ? n : kind === 'mm' ? n / 10 : n * CM_PER_IN
  if (cm <= 0) return { ok: false, message: 'Must be more than zero' }
  if (cm > MAX_CM) return { ok: false, message: `That is over ${kind === 'cm' || kind === 'mm' ? `${MAX_CM} cm` : `${Math.floor(MAX_CM / CM_PER_IN)} inches`}. Check the number` }
  return { ok: true, cm: round(cm, 3) }
}

/** 25.25 -> '25 1/4', to the nearest 1/den. Handles negatives, unlike inchFraction. No inch mark. */
export function fraction(value: number, den = 8): string {
  if (!Number.isFinite(value)) return ''
  const parts = Math.round(Math.abs(value) * den)
  if (!parts) return '0'
  const whole = Math.floor(parts / den)
  let top = parts % den, bottom = den
  while (top && top % 2 === 0) { top /= 2; bottom /= 2 }
  return `${value < 0 ? '−' : ''}${[whole || '', top ? `${top}/${bottom}` : ''].filter(Boolean).join(' ')}`
}
/** A number in its own unit for an input box: a fraction when it is one (to 1/16), otherwise decimals, so nothing is hidden by rounding. */
export function editable(value: number, unit: Unit): string {
  if (!Number.isFinite(value)) return ''
  const near = Math.round(value * 16) / 16
  return (unit === 'in' && Math.abs(near - value) < 0.006 ? fraction(value, 16) : num(value, 2)).replace('−', '-')
}
export const editableCm = (cm: number, unit: Unit) => editable(unit === 'cm' ? cm : cm / CM_PER_IN, unit)
/** For reading, from a value already in `unit`: '64.5 cm' or '25 1/4"'. */
export const show = (value: number, unit: Unit) => !Number.isFinite(value) ? '' : unit === 'in' ? `${fraction(value)}"` : `${num(value, 1).replace(/^-/, '−').replace(/^−0$/, '0')} cm`
export const showCm = (cm: number, unit: Unit) => show(unit === 'cm' ? cm : cm / CM_PER_IN, unit)
/** '+2 cm', '−1 1/2"', or 'Same' when it rounds to nothing. */
export function showDifference(cm: number, unit: Unit): string {
  const s = showCm(cm, unit)
  return s === '0"' || s === '0 cm' ? 'Same' : cm > 0 ? `+${s}` : s
}

export const isMeasured = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
/** Every measurement either person has, with b minus a when both do. */
export function compare(a: Record<string, number>, b: Record<string, number>, ids: readonly string[]) {
  return ids.filter((id) => isMeasured(a[id]) || isMeasured(b[id])).map((id) => {
    const x = isMeasured(a[id]) ? a[id] : null, y = isMeasured(b[id]) ? b[id] : null
    return { id, a: x, b: y, diff: x !== null && y !== null ? round(y - x, 3) : null }
  })
}

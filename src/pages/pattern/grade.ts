// Size chart maths, numbering and text clean-up. No '@' imports here so the unit tests can load it directly.
import { CM_PER_IN, num } from '../../lib/format'
import type { PatternPiece, SizeChart } from '../../lib/types'

type Unit = SizeChart['unit']
export type ChartRow = SizeChart['rows'][number]
const finite = (v: unknown, fallback = 0) => { const n = typeof v === 'string' && !v.trim() ? NaN : Number(v); return v !== null && Number.isFinite(n) ? n : fallback }
const tidy = (n: number, digits = 3) => Number(n.toFixed(digits)) || 0

/** Makes any stored chart safe to draw: at least one size, unique names, a base that exists, real numbers. */
export function safeChart(raw: unknown): SizeChart | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as Partial<SizeChart>
  const sizes: string[] = []
  for (const s of Array.isArray(c.sizes) ? c.sizes : []) { const name = String(s ?? '').trim(); if (name && !sizes.includes(name)) sizes.push(name) }
  if (!sizes.length) sizes.push('One size')
  return {
    unit: c.unit === 'in' ? 'in' : 'cm', sizes, base: sizes.includes(String(c.base)) ? String(c.base) : sizes[0],
    rows: (Array.isArray(c.rows) ? c.rows : []).filter((r) => r && typeof r === 'object').map((r) => ({ name: String(r.name ?? ''), base: finite(r.base), step: finite(r.step) })),
  }
}
export const baseIndex = (c: SizeChart) => Math.max(0, c.sizes.indexOf(c.base))
export const valueAt = (row: Pick<ChartRow, 'base' | 'step'>, index: number, base: number) => tidy(finite(row.base) + finite(row.step) * (index - base))
export const grade = (c: SizeChart) => c.rows.map((r) => c.sizes.map((_, i) => valueAt(r, i, baseIndex(c))))

/** Moves the base without changing a single number in the table. */
export function rebase(c: SizeChart, size: string): SizeChart {
  const to = c.sizes.indexOf(size), from = baseIndex(c)
  return to < 0 ? c : { ...c, base: size, rows: c.rows.map((r) => ({ ...r, base: valueAt(r, to, from) })) }
}
/** 3 decimals in inches and 2 in cm, so going there and back lands on the number she typed. */
export function convertChart(c: SizeChart, unit: Unit): SizeChart {
  if (c.unit === unit) return c
  const f = (n: number) => (unit === 'in' ? tidy(finite(n) / CM_PER_IN, 3) : tidy(finite(n) * CM_PER_IN, 2))
  return { ...c, unit, rows: c.rows.map((r) => ({ ...r, base: f(r.base), step: f(r.step) })) }
}
const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']
/** Carries on the run: 8, 10, 12 -> 14; S, M, L -> XL. */
export function nextSizeName(sizes: string[], end: 'start' | 'end'): string {
  const run = end === 'end' ? sizes : [...sizes].reverse()
  const last = run[run.length - 1], prev = run[run.length - 2]
  const isNum = (s: string | undefined) => s !== undefined && /^\d+(\.\d+)?$/.test(s)
  if (isNum(last)) {
    const gap = isNum(prev) ? Number(last) - Number(prev) : end === 'end' ? 2 : -2
    const guess = tidy(Number(last) + gap)
    if (guess >= 0 && !sizes.includes(String(guess))) return String(guess)
  }
  const letter = LETTERS[LETTERS.indexOf((last ?? '').toUpperCase()) + (end === 'end' ? 1 : -1)]
  if (LETTERS.includes((last ?? '').toUpperCase()) && letter && !sizes.includes(letter)) return letter
  let n = sizes.length + 1
  while (sizes.includes(`Size ${n}`)) n++
  return `Size ${n}`
}
export function addSize(c: SizeChart, end: 'start' | 'end'): SizeChart {
  const name = nextSizeName(c.sizes, end)
  return { ...c, sizes: end === 'end' ? [...c.sizes, name] : [name, ...c.sizes] }
}
/** The last size stays. Removing the base hands the base to its neighbour, keeping that neighbour's numbers. */
export function removeSize(c: SizeChart, index: number): SizeChart {
  if (c.sizes.length <= 1 || !c.sizes[index]) return c
  const kept = c.sizes[index] === c.base ? rebase(c, c.sizes[index + 1] ?? c.sizes[index - 1]) : c
  return { ...kept, sizes: kept.sizes.filter((_, i) => i !== index) }
}
/** Null when the name is blank or already used, because sizes are told apart by name. */
export function renameSize(c: SizeChart, index: number, name: string): SizeChart | null {
  const next = name.trim(), old = c.sizes[index]
  if (!next || old === undefined || c.sizes.some((s, i) => i !== index && s === next)) return null
  return { ...c, base: c.base === old ? next : c.base, sizes: c.sizes.map((s, i) => (i === index ? next : s)) }
}

const row = (name: string, base: number, step: number): ChartRow => ({ name, base, step })
/** Starting points in cm for a size 12 base. She edits them to match her own block. */
export const TEMPLATES: Record<string, ChartRow[]> = {
  Bodice: [row('Bust', 92, 5), row('Waist', 76, 5), row('Shoulder width', 39, 1), row('Back width', 35, 1.2), row('Nape to waist', 41, 0.5), row('Shoulder to bust point', 26, 0.6), row('Neck', 37, 1)],
  Skirt: [row('Waist', 76, 5), row('High hip', 92, 5), row('Hip', 100, 5), row('Waist to knee', 60, 0.5)],
  Trouser: [row('Waist', 76, 5), row('Hip', 100, 5), row('Crotch depth', 28, 0.7), row('Thigh', 58, 3), row('Inseam', 78, 0), row('Waist to floor', 104, 0.5)],
  Sleeve: [row('Upper arm', 29, 1.5), row('Arm length', 59, 0.5), row('Wrist', 16.5, 0.5), row('Sleeve cap height', 15, 0.4)],
}
/** Starts a chart, or adds the rows an existing chart doesn't have yet (in its own unit and base). */
export function withTemplate(chart: SizeChart | null, name: string, unit: Unit): SizeChart {
  const fresh: SizeChart = { unit: 'cm', sizes: ['8', '10', '12', '14', '16'], base: '12', rows: TEMPLATES[name] ?? [] }
  if (!chart) return convertChart(fresh, unit)
  const have = new Set(chart.rows.map((r) => r.name.trim().toLowerCase()))
  return { ...chart, rows: [...chart.rows, ...convertChart(fresh, chart.unit).rows.filter((r) => !have.has(r.name.toLowerCase()))] }
}

const csvText = (s: string) => { const safe = /^[\s]*[=+\-@]|^[\t\r]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe }
export function chartCsv(c: SizeChart): string {
  const lines = [[`Measurement (${c.unit})`, 'Step', ...c.sizes.map((s) => (s === c.base ? `${s} (base)` : s))].map(csvText)]
  grade(c).forEach((values, i) => lines.push([csvText(c.rows[i].name || `Row ${i + 1}`), num(finite(c.rows[i].step), 3), ...values.map((v) => num(v, 3))]))
  return lines.map((l) => l.join(',')).join('\r\n')
}

// ── Pieces ──────────────────────────────────────────────────────────────────
export const safePieces = (raw: unknown): PatternPiece[] => (Array.isArray(raw) ? raw : []).filter((p) => p && typeof p === 'object').map((p: Partial<PatternPiece>) => ({
  name: String(p.name ?? ''), cut: cutCount(p.cut), onFold: Boolean(p.onFold), fabric: String(p.fabric ?? ''), notes: String(p.notes ?? ''),
}))
export const cutCount = (v: unknown) => Math.min(99, Math.max(1, Math.round(finite(v, 1))))
/** A piece cut on the fold still comes off the table as one piece per cut. */
export const totalCut = (pieces: PatternPiece[]) => pieces.reduce((n, p) => n + cutCount(p.cut), 0)

/** One past the highest P-number in use, so a number is never handed out twice. */
export function nextNumber(used: (string | null | undefined)[]): string {
  const top = used.reduce((max, s) => { const m = /^\s*P-?\s*(\d{1,6})\s*$/i.exec(s ?? ''); return m ? Math.max(max, Number(m[1])) : max }, 0)
  return `P-${String(top + 1).padStart(3, '0')}`
}

// ── Matching a chart to a body ──────────────────────────────────────────────
const ALIASES: Record<string, string[]> = {
  bust: ['bust', 'chest'], underbust: ['under bust', 'underbust', 'ribcage', 'rib cage'], waist: ['waist', 'natural waist'], high_hip: ['high hip', 'upper hip'],
  hip: ['hip', 'low hip', 'seat'], shoulder: ['shoulder width', 'shoulder', 'across shoulder', 'shoulder to shoulder'], back_width: ['back width', 'across back', 'cross back', 'x back'],
  nape_waist: ['nape to waist', 'back waist length', 'back length', 'centre back to waist', 'center back to waist', 'back neck to waist'],
  shoulder_bust: ['shoulder to bust point', 'shoulder to bust', 'bust point', 'shoulder to apex'], arm_length: ['arm length', 'sleeve length', 'sleeve', 'shoulder to wrist'],
  upper_arm: ['upper arm', 'bicep', 'biceps', 'sleeve width'], wrist: ['wrist', 'cuff'], neck: ['neck', 'neckline', 'collar'],
  waist_knee: ['waist to knee', 'knee length'], waist_floor: ['waist to floor', 'outseam', 'outside leg'], inseam: ['inseam', 'inside leg', 'inner leg'],
  crotch_depth: ['crotch depth', 'body rise', 'rise', 'seat depth'], thigh: ['thigh', 'upper leg'], height: ['height'],
}
const NOISE = /\b(full|total|finished|garment|body|measurement|circumference|girth|round|around|size)\b/g
const simple = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
/** The body measurement a chart row most likely means, or null. Whole names only: "Waist dart" is not a waist. */
export function matchBody(rowName: string): string | null {
  const plain = simple(rowName), bare = simple(plain.replace(NOISE, ' '))
  const one = (s: string) => s.replace(/s$/, '')
  for (const s of [plain, bare]) if (s) for (const [id, names] of Object.entries(ALIASES)) if (names.some((n) => n === s || one(n) === one(s))) return id
  return null
}
/** Chart minus body in cm for one size. Null where there's nothing to compare. */
export function easeFor(c: SizeChart, size: number, body: Record<string, number>, match: (string | null)[]): (number | null)[] {
  const k = c.unit === 'in' ? CM_PER_IN : 1
  return c.rows.map((r, i) => { const b = match[i] ? body[match[i]!] : undefined; return typeof b === 'number' && b > 0 ? tidy(valueAt(r, size, baseIndex(c)) * k - b) : null })
}
/** Size whose numbers sit nearest the body overall. A tie goes to the larger size, which can be taken in. Null when nothing matches. */
export function closestSize(c: SizeChart, body: Record<string, number>, match: (string | null)[]): number | null {
  let best: { i: number; off: number } | null = null
  c.sizes.forEach((_, i) => {
    const diffs = easeFor(c, i, body, match).filter((d): d is number => d !== null)
    if (!diffs.length) return
    const off = tidy(diffs.reduce((n, d) => n + d * d, 0) / diffs.length, 6)
    if (!best || off <= best.off) best = { i, off }
  })
  return (best as { i: number } | null)?.i ?? null
}

// ── PDF text ────────────────────────────────────────────────────────────────
const SWAP: Record<string, string> = { '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '−': '-', '…': '...', '•': '-', '⅛': ' 1/8', '⅜': ' 3/8', '⅝': ' 5/8', '⅞': ' 7/8', '′': "'", '″': '"', '₨': 'Rs', '€': 'EUR', '™': '(TM)', '\t': '  ' }
/** The PDF's built-in fonts only hold Latin-1. `lost` counts characters that had to be replaced with "?". */
export function pdfText(s: string | null | undefined): { text: string; lost: number } {
  let lost = 0
  const text = [...(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n')].map((ch) => {
    if (SWAP[ch] !== undefined) return SWAP[ch]
    const code = ch.codePointAt(0)!
    if (ch === '\n' || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return ch
    if (/\p{M}|\p{Cf}|\p{Cc}/u.test(ch)) return ''
    if (/\p{Zs}/u.test(ch)) return ' '
    const base = ch.normalize('NFKD').replace(/\p{M}/gu, '')
    if (base && [...base].every((b) => b.codePointAt(0)! <= 126)) return base
    lost++
    return '?'
  }).join('')
  return { text, lost }
}

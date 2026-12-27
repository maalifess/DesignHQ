// Dates without a time are plain 'YYYY-MM-DD' strings and are always treated as local days.
const pad = (n: number) => String(n).padStart(2, '0')
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => toDay(new Date())
export function fromDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (day: string, n: number) => { const d = fromDay(day); d.setDate(d.getDate() + n); return toDay(d) }
/** Whole days from today: 0 today, negative when past. */
export const daysUntil = (day: string) => Math.round((fromDay(day).getTime() - fromDay(today()).getTime()) / 86400000)

export function formatDay(day: string | null | undefined, opts: { year?: boolean; weekday?: boolean } = {}): string {
  if (!day) return 'No date'
  const d = fromDay(day.slice(0, 10))
  const showYear = opts.year ?? d.getFullYear() !== new Date().getFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(opts.weekday && { weekday: 'short' }), ...(showYear && { year: 'numeric' }) })
}
/** "Today", "Tomorrow", "In 5 days", "3 days late" */
export function dueLabel(day: string | null | undefined): string {
  if (!day) return 'No date'
  const n = daysUntil(day)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return '1 day late'
  return n < 0 ? `${-n} days late` : `In ${n} days`
}
export type Urgency = 'late' | 'soon' | 'later' | 'none'
export const urgency = (day: string | null | undefined, done = false): Urgency => {
  if (!day || done) return 'none'
  const n = daysUntil(day)
  return n < 0 ? 'late' : n <= 3 ? 'soon' : 'later'
}
export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 7 * 86400) { const d = Math.floor(s / 86400); return d === 1 ? 'yesterday' : `${d} days ago` }
  return formatDay(toDay(new Date(iso)))
}
export function formatTime(t: string | null): string {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
}
export function duration(ms: number): string {
  const min = Math.floor(ms / 60000)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)}`
}
export function money(n: number, currency = 'PKR'): string {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n) }
  catch { return `${currency} ${n.toLocaleString('en')}` }
}
export const num = (n: number, digits = 2) => String(Number(n.toFixed(digits)))
export const CM_PER_IN = 2.54
export const cmTo = (cm: number, unit: 'cm' | 'in') => (unit === 'cm' ? cm : cm / CM_PER_IN)
export const toCm = (v: number, unit: 'cm' | 'in') => (unit === 'cm' ? v : v * CM_PER_IN)
/** 63.5 cm -> '25"', 64 cm -> '25 1/4"' (nearest eighth) */
export function inchFraction(cm: number): string {
  const eighths = Math.round((cm / CM_PER_IN) * 8)
  const whole = Math.floor(eighths / 8), r = eighths % 8
  if (!r) return `${whole}"`
  const g = r % 4 === 0 ? 4 : r % 2 === 0 ? 2 : 1
  return `${whole ? `${whole} ` : ''}${r / g}/${8 / g}"`
}
export const measure = (cm: number, unit: 'cm' | 'in') => (unit === 'cm' ? `${num(cm, 1)} cm` : inchFraction(cm))
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

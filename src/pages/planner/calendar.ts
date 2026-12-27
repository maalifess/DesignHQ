// Pure date maths and file builders for the planner. Days are 'YYYY-MM-DD'. Day arithmetic runs in UTC, where every
// day is 24 hours long, so clock changes can't skip or repeat one.
const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const DAY = 86_400_000
const toUtc = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d) }
const fromUtc = (ms: number) => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }
const localDay = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const isDay = (s: string | null | undefined): s is string => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(toUtc(s)) && fromUtc(toUtc(s)) === s)
export const shiftDay = (day: string, n: number) => fromUtc(toUtc(day) + n * DAY)
/** 0 is Sunday. */
export const weekday = (day: string) => new Date(toUtc(day)).getUTCDay()
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()
/** The same date n months away, pulled back to the last day when that month is shorter (31 Jan to 28 Feb). */
export function shiftMonth(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const index = y * 12 + (m - 1) + n, year = Math.floor(index / 12), month = index - year * 12 + 1
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(d, daysInMonth(year, month)))}`
}
export const startOfWeek = (day: string, weekStart: number) => shiftDay(day, -((weekday(day) - weekStart + 7) % 7))
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => shiftDay(start, i))
/** Whole weeks covering the month that contains `day`: four to six rows of seven. */
export function monthGrid(day: string, weekStart: number): string[][] {
  const first = `${day.slice(0, 7)}-01`, next = shiftMonth(first, 1), weeks: string[][] = []
  for (let d = startOfWeek(first, weekStart); d < next; d = shiftDay(d, 7)) weeks.push(weekDays(d))
  return weeks
}
export const MAX_REPEAT = 30
export function repeatWeekly(day: string, count: number): string[] {
  const n = Number.isFinite(count) ? Math.min(MAX_REPEAT, Math.max(1, Math.floor(count))) : 1
  return Array.from({ length: n }, (_, i) => shiftDay(day, i * 7))
}
export type DueGroup = 'late' | 'today' | 'week' | 'later' | 'none'
/** 'week' is the next seven days, not the calendar week, so on a Sunday tomorrow's work isn't filed under Later. */
export function dueGroup(day: string | null, now: string): DueGroup {
  if (!day) return 'none'
  if (day < now) return 'late'
  if (day === now) return 'today'
  return day <= shiftDay(now, 7) ? 'week' : 'later'
}

/** Milliseconds worked on each local day between two moments, cut at midnight. */
export function splitByDay(start: number, end: number): { day: string; ms: number }[] {
  const out: { day: string; ms: number }[] = []
  if (!Number.isFinite(start) || !Number.isFinite(end)) return out
  for (let at = start; at < end;) {
    const d = new Date(at), stop = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())
    if (stop <= at) break
    out.push({ day: localDay(d), ms: stop - at })
    at = stop
  }
  return out
}

/** Map.groupBy, which older phones lack. */
export function groupBy<T>(list: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of list) { const k = key(item), group = map.get(k); if (group) group.push(item); else map.set(k, [item]) }
  return map
}

// ── Spreadsheet export ──
/** Text that a spreadsheet would run as a formula is prefixed with an apostrophe. */
export function csvCell(value: string | number): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const safe = /^\s*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
export const buildCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

// ── Calendar file (RFC 5545) ──
export interface IcsItem { id: string; title: string; day: string; time?: string | null; detail?: string; category?: string }
export const escapeIcs = (s: string) => s.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replace(/\r\n|\r|\n/g, '\\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') // oxlint-disable-line no-control-regex
/** Lines may hold 75 octets, not characters. A continuation starts with a space, which counts. */
export function foldIcs(line: string): string {
  const enc = new TextEncoder()
  let out = '', used = 0
  for (const ch of line) {
    const size = enc.encode(ch).length
    if (used + size > 75) { out += '\r\n '; used = 1 }
    out += ch; used += size
  }
  return out
}
const compact = (day: string) => day.replaceAll('-', '')
export function buildIcs(items: IcsItem[], now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', "PRODID:-//Ariba's Atelier//Planner//EN", 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const i of items) {
    if (!isDay(i.day)) continue
    lines.push('BEGIN:VEVENT', `UID:${i.id}@aribas-atelier`, `DTSTAMP:${stamp}`)
    const t = /^(\d{2}):(\d{2})/.exec(i.time ?? '')
    if (t) { // floating local time, one hour long
      const h = Number(t[1])
      lines.push(`DTSTART:${compact(i.day)}T${t[1]}${t[2]}00`, `DTEND:${compact(h === 23 ? shiftDay(i.day, 1) : i.day)}T${pad((h + 1) % 24)}${t[2]}00`)
    } else lines.push(`DTSTART;VALUE=DATE:${compact(i.day)}`, `DTEND;VALUE=DATE:${compact(shiftDay(i.day, 1))}`)
    lines.push(`SUMMARY:${escapeIcs(i.title)}`)
    if (i.detail) lines.push(`DESCRIPTION:${escapeIcs(i.detail)}`)
    if (i.category) lines.push(`CATEGORIES:${escapeIcs(i.category)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldIcs).join('\r\n') + '\r\n'
}

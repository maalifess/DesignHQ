// Pure helpers for the materials list. No app imports, so tests can load them directly.
import { lineCents } from '../tools/maths'

interface Costed { quantity: number; unit_cost: number; status: string }
export const lineTotal = (m: Costed) => lineCents(m.quantity, m.unit_cost)
/** Totals in hundredths. Spent covers what is ordered or already in hand. */
export function totals(rows: Costed[]) {
  let spent = 0, toBuy = 0
  for (const m of rows) if (m.status === 'to_buy') toBuy += lineTotal(m); else spent += lineTotal(m)
  return { spent, toBuy, all: spent + toBuy }
}
/** A link that is safe to open, or null. Bare addresses such as shop.com/page get https://. */
export function safeUrl(text: string | null | undefined): string | null {
  const t = text?.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(t) ? t : `https://${t}`)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.href : null
  } catch { return null }
}
/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? '' : String(v)
  if (typeof v === 'string' && /^\s*[=+\-@]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
export const csv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join('')

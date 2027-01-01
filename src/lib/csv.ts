// Spreadsheet files. No app imports, so tests can load them directly.
type Cell = string | number | null | undefined
/** One cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(v: Cell): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  const text = v ?? '', safe = /^\s*[=+\-@]|^[\t\r]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
export const csv = (rows: Cell[][]) => rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join('')

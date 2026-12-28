// Words for the top of the studio. No imports, so the tests can run this file on its own.
export const greeting = (hour: number) => (hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening')

export const partOfDay = (hour: number) => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 21 ? 'evening' : 'night')

export interface Outlook {
  late: number
  due: number
  /** Classes, fittings and events today. These are never "due" or "late". */
  happening: string[]
  /** The next unfinished collection with a date ahead of today. */
  next: { title: string; days: number } | null
  /** Nothing has been added to the studio yet. */
  empty?: boolean
}
const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 58).trimEnd()}…` : s)

/** "2 things are due today, and Soft Tailoring is due in 2 days." */
export function outlook({ late, due, happening, next, empty }: Outlook): string {
  if (empty) return 'Your studio is ready. Hang your first collection to begin.'
  const parts: string[] = []
  if (late) parts.push(`${late} ${late === 1 ? 'thing is' : 'things are'} late`)
  if (due) parts.push(late ? `${due} ${due === 1 ? 'is' : 'are'} due today` : `${due} ${due === 1 ? 'thing is' : 'things are'} due today`)
  if (happening.length === 1) parts.push(`${clip(happening[0])} is today`)
  else if (happening.length) parts.push(`${happening.length} events are on today`)
  if (!parts.length) parts.push(next ? 'Nothing is due today' : 'Nothing is due soon')
  if (next && parts.length < 3) parts.push(`${clip(next.title)} is due ${next.days === 1 ? 'tomorrow' : `in ${next.days} days`}`)
  if (parts.length === 1) return `${parts[0]}.`
  const last = parts.pop()!
  return `${parts.join(', ')}, and ${last}.`
}

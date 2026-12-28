// What the welcome asks, and how the answers are kept until they are saved.
import { BookOpen, CalendarDays, Images, PencilRuler, Ruler, ShoppingBag } from 'lucide-react'
import type { About, Profile, Swatch } from '@/lib/types'
import type { Icon } from '@/ui'
import type { CutName } from './shapes'

export interface Answers {
  name: string; fullName: string; level: About['level'] | null; university: string; program: string
  makes: string[]; palette: Swatch[]; units: 'cm' | 'in'; currency: string; weekStart: number
  time: About['best_time'] | null; hours: number; focus: string[]
  collection: string; due: string
  /** Made up front, so trying again after a lost connection can't add the collection twice. */ collectionId: string
}

export const LEVELS: { id: NonNullable<About['level']>; label: string; note: string }[] = [
  { id: 'studying', label: 'Studying fashion', note: 'Briefs, critiques and submission weeks' },
  { id: 'working', label: 'Working in fashion', note: 'Clients, samples and seasons' },
  { id: 'love', label: 'Making for the love of it', note: 'My own ideas, my own pace' },
  { id: 'teaching', label: 'Teaching others', note: 'Demonstrations and class samples' },
]
/** `garmentTypes` in lib/garments turns these into the types that come first in menus. */
export const MAKES: { id: string; label: string; cut: CutName | 'bag' }[] = [
  { id: 'dresses', label: 'Dresses', cut: 'dress' },
  { id: 'eastern', label: 'Eastern wear', cut: 'kurta' },
  { id: 'formal', label: 'Bridal and formal', cut: 'gown' },
  { id: 'tailoring', label: 'Tailoring', cut: 'jacket' },
  { id: 'separates', label: 'Shirts and tops', cut: 'shirt' },
  { id: 'knitwear', label: 'Knitwear', cut: 'knit' },
  { id: 'streetwear', label: 'Streetwear', cut: 'street' },
  { id: 'accessories', label: 'Accessories', cut: 'bag' },
]
export const THREADS: Swatch[] = [
  ['Merlot', '#7a0c26'], ['Rose', '#d98a9b'], ['Blush', '#f1cfd4'], ['Brick', '#a8492f'], ['Marigold', '#eba52c'], ['Butter', '#f6e3a1'],
  ['Olive', '#76794a'], ['Emerald', '#1f6b4a'], ['Mint', '#b7dcc6'], ['Sky', '#9cc3de'], ['Cobalt', '#2f55a4'], ['Navy', '#1f2b48'],
  ['Lilac', '#b7a2d3'], ['Plum', '#57294f'], ['Sand', '#d9c8a9'], ['Charcoal', '#33323a'], ['Ivory', '#f6f1e6'], ['Black', '#141116'],
].map(([name, hex]) => ({ name, hex }))
export const MAX_THREADS = 5
export const TIMES: { id: NonNullable<About['best_time']>; label: string; note: string }[] = [
  { id: 'morning', label: 'First thing', note: 'Quiet house, warm tea' },
  { id: 'afternoon', label: 'After lunch', note: 'Good light, steady hands' },
  { id: 'evening', label: 'Golden hour', note: 'When the day slows down' },
  { id: 'night', label: 'Past midnight', note: 'Just one more seam' },
]
export const FOCUS: { id: string; label: string; note: string; icon: Icon }[] = [
  { id: 'dates', label: 'Deadlines', note: 'What is due, and when', icon: CalendarDays },
  { id: 'sketches', label: 'Sketches', note: 'Ideas before they fade', icon: PencilRuler },
  { id: 'boards', label: 'Mood boards', note: 'Pictures, colours, textures', icon: Images },
  { id: 'fit', label: 'Patterns and fit', note: 'Pieces and measurements', icon: Ruler },
  { id: 'money', label: 'Budget and shopping', note: 'What to buy, what it costs', icon: ShoppingBag },
  { id: 'portfolio', label: 'My portfolio', note: 'Finished work to show', icon: BookOpen },
]

/** Starts from what is already known, so going through it again never wipes an answer. */
export function start(profile: Profile | null, googleName: string | null): Answers {
  const about = profile?.about ?? {}, known = profile?.display_name || profile?.full_name || ''
  return {
    name: known || googleName?.split(/\s+/)[0] || '', fullName: (profile?.full_name !== profile?.display_name && profile?.full_name) || googleName || '',
    level: about.level ?? null, university: profile?.university ?? '', program: profile?.program ?? '',
    makes: about.makes ?? [], palette: about.palette ?? [], units: profile?.units ?? 'cm', currency: profile?.currency ?? 'PKR', weekStart: profile?.week_starts_on ?? 1,
    time: about.best_time ?? null, hours: about.weekly_hours ?? 0, focus: about.focus ?? [], collection: '', due: '', collectionId: crypto.randomUUID(),
  }
}
export function toProfile(a: Answers, was: About): Partial<Profile> {
  const name = a.name.trim(), about: About = {
    ...was, level: a.level ?? undefined, makes: a.makes, palette: a.palette, best_time: a.time ?? undefined, weekly_hours: a.hours || undefined, focus: a.focus, steps_hidden: false,
  }
  return {
    display_name: name || null, full_name: a.fullName.trim() || name || null, university: a.university.trim() || null, program: a.program.trim() || null,
    units: a.units, currency: a.currency, week_starts_on: a.weekStart, about, onboarded_at: new Date().toISOString(),
  }
}

/** Takes each answer only if it is the kind of thing it should be, so a damaged or older draft can't break the page. */
function fits(raw: unknown, first: Answers): Answers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const words = (v: unknown, was: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : was)
  const one = <T extends { id: string }>(v: unknown, from: T[], was: T['id'] | null | undefined) => (v === null ? null : from.find((x) => x.id === v)?.id ?? was)
  const out = { ...first }
  for (const k of ['name', 'fullName', 'university', 'program', 'currency', 'collection', 'due', 'collectionId'] as const) if (typeof r[k] === 'string') out[k] = r[k]
  for (const k of ['weekStart', 'hours'] as const) if (Number.isFinite(r[k])) out[k] = r[k] as number
  if (r.units === 'cm' || r.units === 'in') out.units = r.units
  out.level = one(r.level, LEVELS, first.level) as Answers['level']; out.time = one(r.time, TIMES, first.time) as Answers['time']
  out.makes = words(r.makes, first.makes); out.focus = words(r.focus, first.focus)
  if (Array.isArray(r.palette)) out.palette = r.palette.filter((c): c is Swatch => typeof c?.name === 'string' && /^#[0-9a-f]{6}$/i.test(c?.hex)).slice(0, MAX_THREADS)
  return out
}
// A half-finished welcome survives a refresh or a closed laptop, on this device only. Going through it again is kept just for the open tab.
const key = (userId: string, again: boolean) => `atelier-welcome-${userId}${again ? '-again' : ''}`
export function readDraft(userId: string, again: boolean, first: Answers): { step: number; answers: Answers } | null {
  try {
    const d = JSON.parse((again ? sessionStorage : localStorage).getItem(key(userId, again)) ?? 'null')
    return Number.isInteger(d?.step) ? { step: d.step, answers: fits(d.answers, first) } : null
  } catch { return null }
}
export function writeDraft(userId: string, again: boolean, d: { step: number; answers: Answers } | null) {
  try { const store = again ? sessionStorage : localStorage; if (d) store.setItem(key(userId, again), JSON.stringify(d)); else store.removeItem(key(userId, again)) } catch { /* private browsing: it just won't be remembered */ }
}

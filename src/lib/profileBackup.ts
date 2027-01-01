// What the profile in a backup may bring back. No '@' imports, so the unit tests can load it directly.
import { slugify } from './format'
import type { Profile } from './types'

/** Filled in only where they are empty now. */
const TEXT = ['full_name', 'display_name', 'university', 'program', 'bio', 'portfolio_title', 'portfolio_bio', 'portfolio_email', 'portfolio_instagram'] as const
const FILLED = [...TEXT, 'portfolio_slug', 'avatar_path'] as const
/** These always hold something, so being empty can't decide. The backup's replace them. */
const REPLACED = ['units', 'currency', 'week_starts_on'] as const
/** Never who it belonged to, whether the page was public, or whether the welcome was done. */
export type SavedProfile = Partial<Pick<Profile, (typeof FILLED)[number] | (typeof REPLACED)[number]>>

const empty = (v: unknown) => typeof v !== 'string' || !v.trim()
/** Takes each value only if it is the kind of thing it should be. Null when there is nothing to bring back. */
export function readProfile(raw: unknown): SavedProfile | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: SavedProfile = {}
  for (const k of [...TEXT, 'avatar_path'] as const) if (!empty(r[k])) out[k] = (r[k] as string).trim()
  if (r.units === 'cm' || r.units === 'in') out.units = r.units
  if (typeof r.currency === 'string' && /^[A-Z]{3}$/.test(r.currency)) out.currency = r.currency
  if (r.week_starts_on === 0 || r.week_starts_on === 1 || r.week_starts_on === 6) out.week_starts_on = r.week_starts_on
  const slug = empty(r.portfolio_slug) ? '' : slugify(r.portfolio_slug as string)
  if (slug.length >= 3) out.portfolio_slug = slug
  return Object.keys(out).length ? out : null
}
/** Only what would change. */
export function profilePatch(now: Profile, saved: SavedProfile): SavedProfile {
  const keys = [...FILLED.filter((k) => saved[k] && empty(now[k])), ...REPLACED.filter((k) => saved[k] !== undefined && saved[k] !== now[k])]
  return Object.fromEntries(keys.map((k) => [k, saved[k]]))
}
/** Fewer than half of what the Profile page asks for is filled in. */
export const mostlyEmpty = (now: Profile) => (['full_name', 'display_name', 'university', 'program', 'bio'] as const).filter((k) => !empty(now[k])).length < 3

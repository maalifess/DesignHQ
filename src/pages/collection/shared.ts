import { lineCents, parseAmount } from '@/pages/tools/maths'
import type { LookStatus, MaterialStatus, Project, Tables } from '@/lib/types'

export type TabId = 'lineup' | 'work' | 'plan' | 'materials'
type Tone = 'plain' | 'wine' | 'chalk' | 'tape' | 'good' | 'bad'
export const LOOK_TONE: Record<LookStatus, Tone> = { design: 'plain', toile: 'chalk', cutting: 'tape', sewing: 'wine', finished: 'good' }
export const MATERIAL_TONE: Record<MaterialStatus, Tone> = { to_buy: 'tape', ordered: 'chalk', in_hand: 'good' }

export const ofProject = <T extends { project_id: string | null }>(rows: T[], project: Pick<Project, 'id'>) => rows.filter((r) => r.project_id === project.id)
/** The list isn't re-sorted by the cache after a move, so sort where it is shown. */
export const byPosition = (a: { position: number; created_at: string }, b: { position: number; created_at: string }) => a.position - b.position || a.created_at.localeCompare(b.created_at)

/** A typed number, or null when the box is empty or isn't a sensible amount. */
export function readNumber(text: string, max = 999_999_999): number | null {
  const n = parseAmount(text)
  return text.trim() && Number.isFinite(n) && n >= 0 && n <= max ? n : null
}
export const cost = (m: Pick<Tables['materials'], 'quantity' | 'unit_cost'>) => lineCents(Number(m.quantity) || 0, Number(m.unit_cost) || 0) / 100

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !['with', 'from', 'metre', 'metres', 'pattern', 'fabric'].includes(w)))
const share = (a: string, b: string) => { const other = words(b); return [...words(a)].some((w) => other.has(w)) }
type LookRow = Tables['looks']
/** Patterns and materials belong to a collection, not a look, so a look's own are found by garment type and shared words. */
export const patternsFor = (look: LookRow, patterns: Tables['patterns'][]) => patterns.filter((p) => (look.garment_type && p.category?.toLowerCase() === look.garment_type.toLowerCase()) || share(p.title, look.name))
export const materialsFor = (look: LookRow, materials: Tables['materials'][]) => materials.filter((m) => share(m.name, `${look.fabric} ${look.construction}`))

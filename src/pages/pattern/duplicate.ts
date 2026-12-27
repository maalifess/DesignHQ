import { createRow, type TrashItem } from '@/lib/db'
import { copyFile, removeFiles } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Pattern } from '@/lib/types'
import { nextNumber } from './grade'

/** Copies a pattern with its own picture and PDF. Null when anything failed; she has been told and nothing is left behind. */
export async function duplicatePattern(p: Pattern, live: Pattern[], trash: TrashItem[]): Promise<Pattern | null> {
  // Numbers in the trash count too, so restoring one never gives two patterns the same number.
  const all = [...live, ...trash.flatMap((t) => (t.table === 'patterns' ? [t.row] : []))]
  const copies = await Promise.all([p.image_path, p.file_path].map((f) => (f ? copyFile(f) : null)))
  const [image_path, file_path] = copies
  if ((p.image_path && !image_path) || (p.file_path && !file_path)) { void removeFiles(copies); return null }
  const { id: _id, created_at: _c, updated_at: _u, deleted_at: _d, ...rest } = p
  const row = await createRow('patterns', { ...rest, title: `${p.title} copy`, pattern_no: nextNumber(all.map((x) => x.pattern_no)), image_path, file_path })
  if (!row) { void removeFiles(copies); return null }
  toast.ok('Pattern duplicated')
  return row
}

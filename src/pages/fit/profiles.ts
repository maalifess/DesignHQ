import { createRow } from '@/lib/db'
import { copyFile, removeFiles } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { FitProfile } from '@/lib/types'

export const FIT_KIND: Record<FitProfile['kind'], string> = { model: 'Model', client: 'Client', dress_form: 'Dress form', self: 'Me' }
export const FIT_KINDS = Object.entries(FIT_KIND) as [FitProfile['kind'], string][]

/** Copies a profile with its own photo. Null when anything failed; she has been told. */
export async function duplicateProfile(p: FitProfile): Promise<FitProfile | null> {
  const image_path = p.image_path ? await copyFile(p.image_path) : null
  if (p.image_path && !image_path) return null
  const row = await createRow('fit_profiles', { name: `${p.name} copy`, kind: p.kind, measurements: p.measurements, notes: p.notes, image_path })
  if (!row) { void removeFiles([image_path]); return null }
  toast.ok('Profile duplicated')
  return row
}

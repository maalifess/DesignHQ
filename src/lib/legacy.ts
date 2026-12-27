// Brings work made in the first version of the app into the new storage.
import { queryClient } from './db'
import { uploadImage } from './images'
import { supabase } from './supabase'

/** Older sketches and patterns kept whole pictures inside the database. Moves them to file storage, once. */
let running: Promise<void> | null = null
export const upgradeLegacyImages = () => (running ??= upgrade().finally(() => { running = null }))
async function upgrade(): Promise<void> {
  for (const [table, column] of [['sketches', 'image_url'], ['patterns', 'image']] as const) {
    const { data: ids } = await supabase.from(table).select('id').is('image_path', null).not(column, 'is', null)
    for (const { id } of ids ?? []) {
      const { data } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
      const src = (data as Record<string, unknown> | null)?.[column]
      if (typeof src !== 'string' || !src) continue
      const path = src.startsWith('data:') ? (await uploadImage(await (await fetch(src)).blob(), table))?.path : src
      if (path) await supabase.from(table).update({ image_path: path, [column]: null }).eq('id', id).is('image_path', null)
    }
    if (ids?.length) void queryClient.invalidateQueries({ queryKey: [table] })
  }
}

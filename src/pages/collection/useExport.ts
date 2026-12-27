import { useRef, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { toast } from '@/lib/toast'
import type { Project } from '@/lib/types'
import { byPosition, ofProject } from './shared'

/** Makes the PDFs. `progress` is the button text while one is being made. */
export function useExport(project: Project) {
  const looks = useRows('looks'), patterns = useRows('patterns'), materials = useRows('materials')
  const { currency } = useProfile()
  const [progress, setProgress] = useState<string | null>(null)
  const busy = useRef(false)
  const run = async (kind: 'techPack' | 'lookbook') => {
    if (busy.current) return
    if (looks.loading || patterns.loading || materials.loading) return toast.info('Still opening this collection. Try again in a moment.')
    const mine = ofProject(looks.rows, project).sort(byPosition)
    if (kind === 'lookbook' && !mine.length) return toast.info('Add a look first, then make the lookbook.')
    busy.current = true; setProgress('Preparing')
    try {
      const pdf = await import('./pdf')
      const data = { project, looks: mine, patterns: ofProject(patterns.rows, project), materials: ofProject(materials.rows, project), currency }
      const { missing, dropped } = await pdf[kind](data, (done, of) => setProgress(`Look ${done} of ${of}`))
      toast.ok(kind === 'techPack' ? 'Tech pack downloaded' : 'Lookbook downloaded')
      if (missing) toast.info(`${plural(missing, 'picture')} couldn’t be opened, so ${missing === 1 ? 'its space was' : 'their spaces were'} left blank.`)
      if (dropped) toast.info('Emoji and letters outside the Latin alphabet can’t be printed in the PDF, so they were left out.')
    } catch (e) {
      console.warn('Export failed', e)
      toast.error('The PDF could not be made. Check your connection and try again.')
    } finally { busy.current = false; setProgress(null) }
  }
  return { progress, techPack: () => run('techPack'), lookbook: () => run('lookbook') }
}

import { useState } from 'react'
import { plural } from '@/lib/format'
import { importOldWork, markSeen, type OldItem, type OldReport } from '@/lib/importOld'
import { explain } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, Chip } from '@/ui'
import { Meter } from './BackupSection'

/** Shown only when this browser holds work from the first version of the app that isn't in the studio. */
export function OldWork({ items: found, recheck }: { items: OldItem[]; recheck: () => void }) {
  const [items] = useState(found) // stays put while importing, even when the search runs again
  const [off, setOff] = useState<Set<string>>(new Set()), [work, setWork] = useState<number | null>(null), [report, setReport] = useState<OldReport | null>(null)
  const chosen = items.filter((i) => !off.has(i.id))
  const flip = (id: string) => setOff((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const run = async () => {
    setWork(0)
    try { const r = await importOldWork(chosen, (d) => setWork(d)); setReport(r); if (r.added) toast.ok(`Brought in ${plural(r.added, 'item')}`) } catch (e) { toast.error(explain(e)) }
    setWork(null)
  }
  if (report) return (
    <section aria-label="Older work" role="status" className="mb-8 rounded-xl border border-line bg-good-soft p-5">
      <h2 className="font-display text-xl font-bold">{report.added ? `Brought in ${plural(report.added, 'item')}` : 'Nothing was brought in'}</h2>
      {report.guessedDates > 0 && <p className="mt-1">{report.guessedDates === 1 ? 'One deadline' : `${report.guessedDates} deadlines`} only said how many days were left, counted from today. Check the dates in the planner.</p>}
      {report.failed.length > 0 && <p className="mt-1 font-semibold text-bad">Could not bring in: {report.failed.join(', ')}. They are still safe in this browser.</p>}
      <Button className="mt-3" onClick={recheck}>Done</Button>
    </section>
  )
  return (
    <section aria-label="Older work" className="mb-8 rounded-xl border-2 border-tape bg-surface p-5">
      <h2 className="font-display text-xl font-bold">This browser has work that isn’t in your studio</h2>
      <p className="mt-1 max-w-2xl text-ink-2">It was saved here by the earlier version of the app. Bring in what you want to keep. The copy in this browser is left alone.</p>
      <ul className="mt-4 grid max-h-72 gap-x-6 overflow-y-auto sm:grid-cols-2">{items.map((i) => <li key={`${i.table}${i.id}`}><label className="flex min-h-10 cursor-pointer items-center gap-3"><input type="checkbox" checked={!off.has(i.id)} disabled={work !== null} onChange={() => flip(i.id)} className="size-4.5 shrink-0 accent-wine" /><span className="min-w-0 flex-1 truncate font-medium">{i.title}</span><Chip>{i.kind}</Chip></label></li>)}</ul>
      {work !== null ? <Meter done={work} total={chosen.length} label="Bringing in" /> : <div className="mt-4 flex flex-wrap gap-2"><Button variant="primary" disabled={!chosen.length} onClick={() => void run()}>Bring in {plural(chosen.length, 'item')}</Button><Button variant="ghost" onClick={() => { markSeen(items.map((i) => i.id)); recheck() }}>Don’t show this again</Button></div>}
    </section>
  )
}

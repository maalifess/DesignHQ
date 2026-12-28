import { CalendarDays, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EVENT_KIND, isFinished } from '@/lib/constants'
import { updateRow, useProjectMap, useRows } from '@/lib/db'
import { daysUntil, dueLabel, formatTime, fromDay } from '@/lib/format'
import { toast } from '@/lib/toast'
import type { StudioEvent } from '@/lib/types'
import { useGlide, useStagger } from '@/lib/motion'
import { cx, IconButton, LinkButton, Skeleton } from '@/ui'
import { Trouble } from './Trouble'

const DAYS = 14, SHOWN = 7
interface Item { id: string; day: string; title: string; to: string; kind: string; time: string | null; project?: string; event?: StudioEvent }

export function useComingUp() {
  const events = useRows('deadlines'), collections = useRows('projects')
  const projects = useProjectMap()
  const inRange = (day: string, canBeLate: boolean) => { const n = daysUntil(day); return n <= DAYS && (n >= 0 || canBeLate) }
  const items: Item[] = [
    // Only deadlines can be late: a class or fitting that has passed is simply over.
    ...events.rows.filter((e) => !e.done && inRange(e.due_on, e.kind === 'deadline')).map((e) => ({ id: e.id, day: e.due_on, title: e.title, to: '/planner?tab=calendar', kind: EVENT_KIND[e.kind], time: e.due_time, project: projects.get(e.project_id ?? '')?.title, event: e })),
    ...collections.rows.filter((p) => p.due_on && !p.archived_at && !isFinished(p) && inRange(p.due_on, true)).map((p) => ({ id: p.id, day: p.due_on!, title: p.title, to: `/collections/${p.id}`, kind: 'Collection due', time: null })),
  ].sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.title.localeCompare(b.title))
  return { items, loading: events.loading || collections.loading, error: events.error ?? collections.error, retry: () => { void events.retry(); void collections.retry() } }
}

const markDone = async (e: StudioEvent) => {
  if (await updateRow('deadlines', e.id, { done: true })) toast.ok(`"${e.title}" is done`, { label: 'Undo', run: () => void updateRow('deadlines', e.id, { done: false }) })
}

export function ComingUp({ data: { items, loading, error, retry } }: { data: ReturnType<typeof useComingUp> }) {
  const glide = useGlide<HTMLOListElement>(), stagger = useStagger(!loading)
  return (
    <section aria-labelledby="coming-up" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 id="coming-up" className="font-display text-xl font-bold">Coming up</h2><Link to="/planner?tab=calendar" className="inline-flex min-h-10 items-center text-sm font-semibold text-accent hover:underline">{items.length > SHOWN ? `See all ${items.length}` : 'Calendar'}</Link></div>
      {loading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-13" />)}</div> : error ? <Trouble message={error} retry={retry} />
        : !items.length ? <div className="rounded-xl border-2 border-dashed border-line px-5 py-6"><CalendarDays className="mb-2 size-6 text-accent" aria-hidden /><p className="mb-4 text-ink-2">Nothing in the next two weeks.</p><LinkButton to="/planner?tab=calendar" size="sm" className="min-h-10">Add a date</LinkButton></div>
          : <ol ref={glide} className={cx('relative border-t border-line', stagger)}>{items.slice(0, SHOWN).map((i, n, all) => <Row key={i.id} item={i} repeat={all[n - 1]?.day === i.day} />)}</ol>}
    </section>
  )
}

function Row({ item: i, repeat }: { item: Item; repeat: boolean }) {
  const n = daysUntil(i.day), d = fromDay(i.day), late = n < 0
  return (
    <li data-flip={i.id} className="relative flex items-center gap-3 border-b border-line py-2.5">
      <div className={cx('w-12 shrink-0 self-start rounded-md py-1 text-center', late ? 'bg-bad-soft text-bad' : n === 0 ? 'bg-tape text-[#2a1019]' : 'text-ink', repeat && !late && 'invisible')}>
        <span className="block text-xs font-semibold">{d.toLocaleDateString('en-GB', { weekday: 'short' })}</span><span className="block text-lg leading-tight font-bold tabular-nums">{d.getDate()}</span>
      </div>
      <div className="min-w-0 flex-1">
        <Link to={i.to} className="block font-semibold break-words after:absolute after:inset-0 hover:underline">{i.title}</Link>
        <p className="text-sm text-ink-2"><span className={cx(late && 'font-semibold text-bad')}>{dueLabel(i.day)}</span>{i.time && ` at ${formatTime(i.time)}`}. {i.kind}{i.project && ` for ${i.project}`}</p>
      </div>
      {i.event?.kind === 'deadline' && <IconButton icon={Check} className="relative" label={`Mark ${i.title} done`} onClick={() => void markDone(i.event!)} />}
    </li>
  )
}

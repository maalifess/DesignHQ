import { lineCents } from '@/pages/tools/maths'
import { Moon, NotebookPen, PencilRuler, Pin, Plus, ShoppingBag, Sun, Sunrise, Sunset, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNow } from '@/app/Timer'
import { useProfile } from '@/lib/auth'
import { isFinished } from '@/lib/constants'
import { useRows } from '@/lib/db'
import { ago, daysUntil, money, plural } from '@/lib/format'
import { useNewParam, useTitle } from '@/lib/nav'
import type { Project } from '@/lib/types'
import { Button, cx, ErrorState, LinkButton, Skeleton, StudioImage } from '@/ui'
import { CollectionDialog } from './studio/CollectionDialog'
import { ComingUp, useComingUp } from './studio/ComingUp'
import { FirstSteps } from './studio/FirstSteps'
import { Focus } from './studio/Focus'
import { BareHanger, GarmentCard, NewGarment, Rail } from './studio/GarmentCard'
import { Hours } from './studio/Hours'
import { greeting, outlook, partOfDay } from './studio/summary'
import { Trouble } from './studio/Trouble'

const HANG = 'w-38 shrink-0 sm:w-48'
const byDue = (a: Project, b: Project) => (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || b.created_at.localeCompare(a.created_at)

export default function Studio() {
  useTitle('Studio')
  const [adding, setAdding] = useState(false)
  useNewParam(() => setAdding(true))
  const comingUp = useComingUp()
  return (
    <div className="space-y-9">
      <Hero onNew={() => setAdding(true)} />
      <FirstSteps />
      <div className="grid items-start gap-x-10 gap-y-9 lg:grid-cols-[1.35fr_1fr]">
        <Focus />
        <div className="min-w-0 space-y-6"><ComingUp data={comingUp} /><Nudges /></div>
      </div>
      <div className="grid items-start gap-x-10 gap-y-9 lg:grid-cols-[1.9fr_1fr]"><RecentSketches /><Hours /></div>
      <RecentNotes />
      <CollectionDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

// ── The rail ────────────────────────────────────────────────────────────────
function Hero({ onNew }: { onNew: () => void }) {
  const { rows, loading, error, retry } = useRows('projects')
  const active = rows.filter((p) => !p.archived_at && !isFinished(p)).sort(byDue)
  return (
    <section aria-label="Your collections" className="marking-paper -mx-4 -mt-4 border-y border-line bg-surface pt-7 shadow-soft sm:mx-0 sm:mt-0 sm:rounded-3xl sm:border">
      <Greeting />
      {error ? <div className="p-5 sm:p-7"><ErrorState message={error} retry={retry} /></div> : (
        <div className="relative mt-6">
          <Rail />
          <div className="relative overflow-x-auto overscroll-x-contain pb-6">
            <ul className="flex w-max min-w-full gap-6 px-5 sm:gap-9 sm:px-8">
              {loading ? [0, 1, 2].map((i) => <li key={i} className={HANG}><BareHanger /><Skeleton className="garment -mt-7 aspect-[5/7]" /><Skeleton className="mt-3 h-5" /><Skeleton className="mt-2 h-4 w-2/3" /></li>) : (<>
                {active.map((p, i) => <li key={p.id} className={HANG}><GarmentCard project={p} order={i} /></li>)}
                <li className={HANG}><NewGarment onClick={onNew} order={active.length} /></li>
                {!active.length && <li className="w-42 shrink-0 pt-20 sm:w-80 sm:pt-24"><p className="font-display text-xl font-bold">{rows.length ? 'Nothing in progress' : 'The rail is ready'}</p><p className="mt-1.5 text-ink-2">{rows.length ? 'Finished and archived work is on the collections page. Start the next one whenever you like.' : 'Every collection you add hangs here with its due date and how far along it is.'}</p><Button variant="primary" icon={Plus} className="mt-4" onClick={onNew}>Add a collection</Button></li>}
                {!active.length && [0, 1].map((i) => <li key={i} aria-hidden className="hidden w-24 lg:block"><BareHanger /></li>)}
              </>)}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}

const GOOD_HOURS = { morning: [Sunrise, 'Mornings are your best time. Make something before the day begins.'], afternoon: [Sun, 'This is your good hour, while the light lasts.'], evening: [Sunset, 'Golden hour, when your good ideas turn up.'], night: [Moon, 'Past midnight thoughts welcome. Your best hours are now.'] } as const
function Greeting() {
  const { name, about } = useProfile()
  const now = useNow(true, 60_000)
  const projects = useRows('projects'), tasks = useRows('tasks'), events = useRows('deadlines')
  const ready = !projects.loading && !tasks.loading && !events.loading, failed = projects.error || tasks.error || events.error
  const live = projects.rows.filter((p) => !p.archived_at && !isFinished(p) && p.due_on).sort(byDue)
  const dues = [...tasks.rows.filter((t) => t.status !== 'done' && t.due_on).map((t) => t.due_on!), ...events.rows.filter((e) => !e.done && e.kind === 'deadline').map((e) => e.due_on), ...live.map((p) => p.due_on!)].map(daysUntil)
  const next = live.find((p) => daysUntil(p.due_on!) > 0)
  const hour = new Date(now).getHours(), part = partOfDay(hour), [Sky, cheer] = GOOD_HOURS[part]
  const line = outlook({
    late: dues.filter((n) => n < 0).length, due: dues.filter((n) => n === 0).length,
    happening: events.rows.filter((e) => !e.done && e.kind !== 'deadline' && daysUntil(e.due_on) === 0).map((e) => e.title),
    next: next ? { title: next.title, days: daysUntil(next.due_on!) } : null,
    empty: !projects.rows.length && !tasks.rows.length && !events.rows.length,
  })
  return (
    <div className="px-5 sm:px-8">
      <h1 className="enter font-display text-3xl leading-tight font-bold break-words sm:text-5xl">{greeting(hour)}{name && `, ${name}`}</h1>
      {ready ? !failed && <p className="enter mt-1.5 max-w-2xl text-base text-ink-2 [animation-delay:80ms]">{line}</p> : <Skeleton className="mt-2.5 h-5 w-72 max-w-full" />}
      {ready && about.best_time === part && <p className="enter mt-3 flex w-fit items-start gap-2 rounded-2xl bg-tape-soft px-3 py-1.5 text-sm font-medium text-tape-ink [animation-delay:200ms]"><Sky className="mt-0.5 size-4 shrink-0" aria-hidden />{cheer}</p>}
    </div>
  )
}

// ── Money and shopping, only when there is something to say ──────────────────
function Nudges() {
  const { rows: materials } = useRows('materials'), { rows: projects } = useRows('projects')
  const { currency } = useProfile()
  const cost = (m: (typeof materials)[number]) => lineCents(Number(m.quantity) || 0, Number(m.unit_cost) || 0)
  const buy = materials.filter((m) => m.status === 'to_buy'), buyCost = buy.reduce((n, m) => n + cost(m), 0) / 100
  const tight = projects.filter((p) => !p.archived_at && !isFinished(p) && Number(p.budget) > 0).map((p) => {
    const spent = materials.filter((m) => m.project_id === p.id).reduce((n, m) => n + cost(m), 0) / 100
    return { p, spent, share: spent / Number(p.budget) }
  }).filter((x) => x.share >= 0.85).sort((a, b) => b.share - a.share).slice(0, 2)
  if (!buy.length && !tight.length) return null
  return (
    <div className="stagger space-y-2">
      {tight.map(({ p, spent, share }) => <Link key={p.id} to={`/collections/${p.id}`} className="flex gap-3 rounded-lg bg-bad-soft px-4 py-3 transition-[filter,translate] duration-250 ease-out hover:translate-x-1 hover:brightness-97"><TriangleAlert className="mt-0.5 size-4.5 shrink-0 text-bad" aria-hidden /><span className="min-w-0"><strong className="block font-semibold break-words text-bad">{p.title} is {share > 1 ? 'over budget' : share === 1 ? 'at its budget' : 'close to its budget'}</strong><span className="text-sm">Materials come to {money(spent, currency)} against {money(Number(p.budget), currency)}.</span></span></Link>)}
      {buy.length > 0 && <Link to="/materials" className="flex gap-3 rounded-lg bg-tape-soft px-4 py-3 text-tape-ink transition-[filter,translate] duration-250 ease-out hover:translate-x-1 hover:brightness-97"><ShoppingBag className="mt-0.5 size-4.5 shrink-0" aria-hidden /><span className="min-w-0"><strong className="block font-semibold">{plural(buy.length, 'thing')} to buy{buyCost > 0 && `, about ${money(buyCost, currency)}`}</strong><span className="line-clamp-2 text-sm break-words">{buy.slice(0, 4).map((m) => m.name).join(', ')}{buy.length > 4 && ` and ${buy.length - 4} more`}</span></span></Link>}
    </div>
  )
}

// ── Work she touched lately ─────────────────────────────────────────────────
const recent = <T extends { updated_at: string }>(a: T, b: T) => b.updated_at.localeCompare(a.updated_at)
const MORE = 'inline-flex min-h-10 items-center text-sm font-semibold text-accent hover:underline'

function RecentSketches() {
  const { rows, loading, error, retry } = useRows('sketches')
  const list = [...rows].sort(recent).slice(0, 5)
  return (
    <section aria-labelledby="recent-sketches" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 id="recent-sketches" className="font-display text-xl font-bold">Recent sketches</h2>{rows.length > 0 && <Link to="/sketchbook" className={MORE}>Open sketchbook</Link>}</div>
      {loading ? <Skeleton className="h-72" /> : error ? <Trouble message={error} retry={retry} />
        : !list.length ? <div className="marking-paper flex flex-col items-start rounded-xl border-2 border-dashed border-line px-6 py-10"><PencilRuler className="mb-2 size-7 text-accent" aria-hidden /><p className="mb-4 text-ink-2">A blank page. Draw something small, or add a photo of a paper sketch.</p><LinkButton to="/sketchbook/new" icon={PencilRuler}>Start a sketch</LinkButton></div>
          : <ul className="stagger grid gap-3 max-sm:-mx-4 max-sm:snap-x max-sm:scroll-px-4 max-sm:auto-cols-max max-sm:grid-flow-col max-sm:overflow-x-auto max-sm:px-4 max-sm:pt-1 max-sm:pb-5 sm:grid-cols-4 sm:grid-rows-2">{list.map((s, i) => (
            <li key={s.id} className={cx('max-sm:snap-start', i === 0 ? 'max-sm:w-60 sm:col-span-2 sm:row-span-2' : 'max-sm:w-45')}>
              <Link to={`/sketchbook/${s.id}`} className="group block h-full"><figure className="flex h-full flex-col"><div className={cx('lift relative w-full overflow-hidden rounded-xl border border-line shadow-soft group-hover:-translate-y-1 group-hover:shadow-lift', i === 0 ? 'aspect-4/3 sm:aspect-auto sm:flex-1' : 'aspect-square')}><StudioImage path={s.image_path} alt="" size={i === 0 ? 'full' : 'thumb'} className="absolute inset-0 size-full bg-white transition-[scale] duration-500 ease-out group-hover:scale-104" /></div><figcaption className="mt-1.5 truncate text-sm font-medium group-hover:underline">{s.title || 'Untitled sketch'}</figcaption></figure></Link>
            </li>))}</ul>}
    </section>
  )
}

function RecentNotes() {
  const { rows, loading, error, retry } = useRows('notes')
  const list = [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || recent(a, b)).slice(0, 3)
  return (
    <section aria-labelledby="recent-notes" className="border-t border-line pt-6">
      <div className="mb-2 flex items-center justify-between gap-3"><h2 id="recent-notes" className="font-display text-xl font-bold">Notes</h2>{rows.length > 0 && <Link to="/notes" className={MORE}>All notes</Link>}</div>
      {loading ? <Skeleton className="h-24" /> : error ? <Trouble message={error} retry={retry} />
        : !list.length ? <div className="flex flex-wrap items-center gap-4"><p className="text-ink-2">Keep feedback, fittings and measurements where you can find them again.</p><LinkButton to="/notes?new=1" icon={NotebookPen}>Write a note</LinkButton></div>
          : <ul className="stagger grid gap-x-8 md:grid-cols-3">{list.map((n) => <li key={n.id} className="min-w-0 border-b border-line last:border-0 md:border-0"><Link to={`/notes/${n.id}`} className="group block py-3"><span className="flex items-center gap-1.5">{n.pinned && <Pin className="size-3.5 shrink-0 text-accent" aria-label="Pinned" />}<span className="truncate font-semibold group-hover:underline">{n.title || 'Untitled note'}</span></span>{n.body.trim() && <span className="mt-1 line-clamp-2 text-ink-2">{n.body}</span>}<span className="mt-1 block text-sm text-ink-2">Edited {ago(n.updated_at)}</span></Link></li>)}</ul>}
    </section>
  )
}

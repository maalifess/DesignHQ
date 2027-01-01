import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Download, List, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { isFinished } from '@/lib/constants'
import { updateRow, useProjectMap, useRows } from '@/lib/db'
import { download } from '@/lib/download'
import { dueLabel, formatDay, formatTime, fromDay, plural, today } from '@/lib/format'
import { fadeAway, Pill, useGlide, useStagger } from '@/lib/motion'
import { useNewParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Project, StudioEvent, Task } from '@/lib/types'
import { Button, cx, Dialog, EmptyState, ErrorState, IconButton, Segmented, Skeleton } from '@/ui'
import { buildIcs, groupBy, isDay, monthGrid, shiftDay, shiftMonth, startOfWeek } from './calendar'
import { DoneButton, dropAnimation, EventDialog, Held, KIND, LIST, moveTask, slideAway, Struck, TaskDialog, useHold, useMedia, useSlide, type EventDraft, type ItemType, type TaskDraft } from './shared'
import { ProjectTag } from './TaskBoard'

type Source = { table: 'deadlines'; row: StudioEvent } | { table: 'tasks'; row: Task } | { table: 'projects'; row: Project }
type Item = Source & { key: string; type: ItemType; title: string; day: string; time: string | null; done: boolean; project: Project | undefined }
const TYPES = Object.keys(KIND) as ItemType[]
const longDay = (day: string) => fromDay(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const monthName = (day: string) => fromDay(day).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

function Chip({ item, onOpen }: { item: Item; onOpen: (i: Item) => void }) {
  const d = useDraggable({ id: item.key, data: { item } }), k = KIND[item.type]
  return (
    <button ref={d.setNodeRef} type="button" {...d.listeners} onClick={(e) => { e.stopPropagation(); onOpen(item) }} title={`${k.label}: ${item.title}${item.time ? `, ${formatTime(item.time)}` : ''}`}
      className={cx('flex min-h-6.5 w-full touch-manipulation items-center gap-1.5 rounded px-1.5 text-left text-xs font-semibold transition-[filter,opacity,scale] duration-200 select-none hover:brightness-95 active:scale-98', k.chip, item.done && 'opacity-60', d.isDragging && 'opacity-30')}>
      {item.done ? <Check className="size-3 shrink-0" aria-hidden /> : <k.icon className="size-3 shrink-0" aria-hidden />}
      <span className="sr-only">{k.label}{item.done && ', done'}: </span><span className="truncate"><Struck done={item.done}>{item.title}</Struck></span>
    </button>
  )
}
interface CellProps { day: string; inMonth: boolean; selected: boolean; isToday: boolean; items: Item[]; compact: boolean; onPick: (day: string) => void; onMore: (day: string) => void; onOpen: (i: Item) => void }
function DayCell({ day, inMonth, selected, isToday, items, compact, onPick, onMore, onOpen }: CellProps) {
  const { setNodeRef, isOver } = useDroppable({ id: day })
  const most = items.length > 3 ? 2 : 3
  const label = `${longDay(day)}${isToday ? ', today' : ''}, ${items.length ? plural(items.length, 'item') : 'nothing planned'}`
  const number = <span className={cx('inline-flex size-7 items-center justify-center rounded-full text-sm tabular-nums', isToday ? 'bg-wine font-bold text-on-wine' : inMonth ? 'font-semibold' : 'text-ink-2')}>{Number(day.slice(8))}</span>
  if (compact) return (
    <div role="gridcell" aria-selected={selected} className="min-w-0">
      <button type="button" data-day={day} tabIndex={selected ? 0 : -1} aria-label={label} onClick={() => onPick(day)} className={"flex h-13 w-full flex-col items-center gap-1 rounded-lg pt-1 transition-[scale] duration-200 active:scale-92"}>
        {number}<span aria-hidden className="flex h-2.5 items-center gap-1">{items.slice(0, 3).map((i) => <span key={i.key} className={cx('size-2 shrink-0', KIND[i.type].mark, i.done && 'opacity-40')} />)}{items.length > 3 && <span className="text-[0.625rem] leading-none font-bold text-ink-2">+</span>}</span>
      </button>
    </div>
  )
  return (
    <div ref={setNodeRef} role="gridcell" aria-selected={selected} onClick={() => onPick(day)} className={cx('group/day flex min-h-26 min-w-0 cursor-pointer flex-col gap-1 border-t border-l border-line p-1.5 transition-colors duration-200', inMonth ? 'bg-surface hover:bg-sunk/40' : 'bg-sunk/50', isOver && 'bg-chalk-soft! ring-2 ring-chalk ring-inset')}>
      <button type="button" data-day={day} tabIndex={selected ? 0 : -1} aria-label={`${label}. Add something`} className="flex min-h-7 items-center justify-between rounded text-left">{number}<Plus className="mr-1 size-3.5 scale-50 text-ink-2 opacity-0 transition-[scale,opacity] duration-200 ease-spring group-focus-within/day:scale-100 group-focus-within/day:opacity-100 group-hover/day:scale-100 group-hover/day:opacity-100" aria-hidden /></button>
      {items.slice(0, most).map((i) => <Chip key={i.key} item={i} onOpen={onOpen} />)}
      {items.length > most && <button type="button" onClick={(e) => { e.stopPropagation(); onMore(day) }} className="min-h-6.5 rounded px-1.5 text-left text-xs font-semibold text-ink-2 transition-colors duration-200 hover:bg-sunk hover:text-ink">{items.length - most} more</button>}
    </div>
  )
}
function ItemRow({ item, late, onOpen, onDone }: { item: Item; late?: boolean; onOpen: (i: Item) => void; onDone: (i: Item) => void }) {
  const k = KIND[item.type]
  return (
    <li data-flip={item.key} className="flex items-center gap-1 pr-3">
      {item.table === 'projects' ? <span className="size-10 shrink-0" /> : <DoneButton done={item.done} title={item.title} onClick={() => onDone(item)} />}
      <button type="button" onClick={() => onOpen(item)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left hover:[&_.t]:underline">
        <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-md', k.chip)}><k.icon className="size-4" aria-hidden /></span>
        <span className="min-w-0 flex-1"><span className={cx('t line-clamp-2 font-semibold break-words transition-colors duration-300', item.done && 'text-ink-2')}><Struck done={item.done}>{item.title}</Struck></span><span className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs text-ink-2"><span>{k.label}</span>{late && <span className="font-semibold text-bad">{formatDay(item.day)}, {dueLabel(item.day)}</span>}{item.table !== 'projects' && <ProjectTag project={item.project} />}</span></span>
        {item.time && <span className="shrink-0 text-sm font-semibold tabular-nums">{formatTime(item.time)}</span>}
      </button>
    </li>
  )
}

function Agenda({ items, held, onOpen, onDone, onAdd }: { items: Item[]; held: ReadonlyMap<string, true>; onOpen: (i: Item) => void; onDone: (i: Item) => void; onAdd: () => void }) {
  const [all, setAll] = useState(false), glide = useGlide<HTMLDivElement>(), first = useStagger()
  const now = today(), limit = shiftDay(now, 60)
  const late = items.filter((i) => i.day < now && (!i.done || held.has(i.key)) && i.type !== 'class' && i.type !== 'event'), ahead = items.filter((i) => i.day >= now), near = all ? ahead : ahead.filter((i) => i.day <= limit)
  const days = [...groupBy(near, (i) => i.day)]
  if (!late.length && !ahead.length) return <EmptyState icon={CalendarDays} title="Nothing coming up" action={<Button variant="primary" icon={CalendarPlus} onClick={onAdd}>Add a date</Button>}>Add a deadline, class or fitting and it will show here.</EmptyState>
  return (
    <div ref={glide} className={cx('relative max-w-3xl space-y-6', first)}>
      {late.length > 0 && <section data-late><h2 className="mb-2 font-display text-xl font-bold text-bad">Late</h2><ul className={LIST}>{late.map((i) => <ItemRow key={i.key} late item={i} onOpen={onOpen} onDone={onDone} />)}</ul></section>}
      {days.map(([day, list]) => <section key={day}><h2 data-flip={day} className="mb-2 flex flex-wrap items-baseline gap-x-3 font-display text-xl font-bold">{formatDay(day, { weekday: true })}<span className="font-sans text-sm font-medium text-ink-2">{dueLabel(day)}</span></h2><ul className={LIST}>{list.map((i) => <ItemRow key={i.key} item={i} onOpen={onOpen} onDone={onDone} />)}</ul></section>)}
      {near.length < ahead.length && <Button onClick={() => setAll(true)}>Show {plural(ahead.length - near.length, 'later item')}</Button>}
    </div>
  )
}

export function CalendarView() {
  const events = useRows('deadlines'), tasks = useRows('tasks'), projectRows = useRows('projects')
  const projects = useProjectMap()
  const weekStart = useProfile().profile?.week_starts_on ?? 1
  const go = useNavigate()
  const [params, setParams] = useSearchParams()
  const linked = params.get('day'), agenda = params.get('view') === 'agenda'
  const compact = useMedia('(max-width: 767px)')
  const [day, setDay] = useState(() => (isDay(linked) ? linked : today())), month = day.slice(0, 7)
  const [hidden, setHidden] = useState<Set<ItemType>>(new Set())
  const [event, setEvent] = useState<EventDraft | null>(null), [task, setTask] = useState<TaskDraft | null>(null), [more, setMore] = useState<string | null>(null), [dragging, setDragging] = useState<Item | null>(null)
  const [moved, setMoved] = useState<{ key: string; day: string } | null>(null) // just dropped, and the saved date is a moment behind
  const [held, hold] = useHold<true>((key) => { const row = document.querySelector<HTMLElement>(`[data-late] [data-flip="${key}"]`); if (row?.querySelector('[aria-checked=true]')) fadeAway(row, 'item') })
  const grid = useRef<HTMLDivElement>(null), refocus = useRef(false)
  const name = useSlide<HTMLSpanElement>(month, 14), sheet = useSlide<HTMLDivElement>(month, 56)
  /** Changes the day; when that is in another month, this month slides out of its way. */
  const travel = (to: string) => { if (to.slice(0, 7) !== month) slideAway(sheet.current, to > day ? -56 : 56); setDay(to) }
  const write = useRef(setParams); write.current = setParams
  useNewParam((id) => setEvent({ due_on: day, project_id: id }))
  // Links such as search results point at a day; after that the address follows the calendar, so a reload stays put.
  useEffect(() => { if (isDay(linked)) setDay(linked) }, [linked])
  useEffect(() => {
    const t = setTimeout(() => { if (day !== (linked ?? today())) write.current((p) => { p.set('tab', 'calendar'); p.set('day', day); return p }, { replace: true }) }, 350)
    return () => clearTimeout(t)
  }, [day]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (refocus.current) { refocus.current = false; grid.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus() } }, [day])

  const items = useMemo<Item[]>(() => [
    ...events.rows.filter((r) => !r.deleted_at).map((row): Item => ({ table: 'deadlines', row, key: `e${row.id}`, type: row.kind in KIND ? row.kind : 'event', title: row.title, day: row.due_on, time: row.due_time, done: row.done, project: projects.get(row.project_id ?? '') })),
    ...tasks.rows.filter((r) => r.due_on && !r.deleted_at).map((row): Item => ({ table: 'tasks', row, key: `t${row.id}`, type: 'task', title: row.title, day: row.due_on!, time: null, done: row.status === 'done', project: projects.get(row.project_id ?? '') })),
    ...projectRows.rows.filter((r) => r.due_on && !r.archived_at).map((row): Item => ({ table: 'projects', row, key: `p${row.id}`, type: 'collection', title: row.title, day: row.due_on!, time: null, done: isFinished(row), project: row })),
  ].map((i) => (i.key === moved?.key ? { ...i, day: moved.day } : i)).filter((i) => isDay(i.day)).sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.title.localeCompare(b.title)), [events.rows, tasks.rows, projectRows.rows, projects, moved])
  const visible = useMemo(() => items.filter((i) => !hidden.has(i.type)), [items, hidden])
  const byDay = useMemo(() => groupBy(visible, (i) => i.day), [visible])
  const weeks = useMemo(() => monthGrid(day, weekStart), [month, weekStart]) // eslint-disable-line react-hooks/exhaustive-deps
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }))

  const openItem = (i: Item) => { setMore(null); if (i.table === 'deadlines') setEvent(i.row); else if (i.table === 'tasks') setTask(i.row); else go(`/collections/${i.row.id}`) }
  const toggleDone = async (i: Item) => {
    hold(i.key, true)
    if (i.table === 'tasks') return moveTask(tasks.rows, i.row, i.done ? 'todo' : 'done')
    if (i.table === 'deadlines' && await updateRow('deadlines', i.row.id, { done: !i.done })) toast.ok(i.done ? 'Marked as not done' : 'Marked as done')
  }
  const setDue = (i: Item, due_on: string) => i.table === 'deadlines' ? updateRow('deadlines', i.row.id, { due_on }) : i.table === 'tasks' ? updateRow('tasks', i.row.id, { due_on }) : updateRow('projects', i.row.id, { due_on })
  const drop = async ({ over }: DragEndEvent) => {
    const i = dragging; setDragging(null)
    if (!i || !over || over.id === i.day) return
    const to = String(over.id)
    setMoved({ key: i.key, day: to }); setTimeout(() => setMoved(null), 80)
    if (await setDue(i, to)) toast.ok(`Moved to ${formatDay(to, { weekday: true })}`, { label: 'Undo', run: () => void setDue(i, i.day) })
  }
  const onKey = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).dataset.day || e.altKey || e.ctrlKey || e.metaKey) return
    const start = startOfWeek(day, weekStart)
    const keys: Record<string, (() => string) | undefined> = { ArrowLeft: () => shiftDay(day, -1), ArrowRight: () => shiftDay(day, 1), ArrowUp: () => shiftDay(day, -7), ArrowDown: () => shiftDay(day, 7), Home: () => start, End: () => shiftDay(start, 6), PageUp: () => shiftMonth(day, -1), PageDown: () => shiftMonth(day, 1) }
    const to = keys[e.key]?.()
    if (!to) return
    e.preventDefault()
    if (to !== day) { refocus.current = true; travel(to) }
  }
  const pick = (d: string) => { travel(d); if (!compact) setEvent({ due_on: d }) }
  const exportIcs = () => {
    const ahead = items.filter((i) => i.day >= today() && !i.done)
    if (!ahead.length) return toast.info('There is nothing coming up to export')
    download(new Blob([buildIcs(ahead.map((i) => ({ id: `${i.table}-${i.row.id}`, day: i.day, time: i.time, category: KIND[i.type].label, title: i.type === 'collection' ? `${i.title} due` : i.title, detail: [i.table === 'deadlines' ? i.row.detail : i.table === 'tasks' ? i.row.notes : '', i.table !== 'projects' && i.project ? `Collection: ${i.project.title}` : ''].filter(Boolean).join('\n') })))], { type: 'text/calendar;charset=utf-8' }), 'studio-dates.ics')
    toast.ok(`Exported ${plural(ahead.length, 'date')}`)
  }

  const failed = [events, tasks, projectRows].find((x) => x.error && !x.rows.length)
  if (failed) return <ErrorState message={failed.error!} retry={() => { void events.retry(); void tasks.retry(); void projectRows.retry() }} />
  const now = today(), dayItems = byDay.get(day) ?? [], moreItems = more ? byDay.get(more) ?? [] : []
  const legend = (
    <div role="group" aria-label="Show on the calendar" className={cx('flex flex-wrap gap-1.5', compact && !agenda ? 'mt-5' : 'mb-4')}>{TYPES.map((t) => { const k = KIND[t], on = !hidden.has(t); return (
      <button key={t} type="button" aria-pressed={on} onClick={() => setHidden((h) => { const n = new Set(h); if (on) n.add(t); else n.delete(t); return n })} className={cx('flex min-h-10 items-center gap-2 rounded-md px-2.5 text-sm font-semibold transition-colors duration-200 hover:bg-sunk', !on && 'text-ink-2')}>
        {compact ? <span aria-hidden className="flex size-4 items-center justify-center"><span className={cx('size-2 transition-opacity duration-200', k.mark, !on && 'opacity-35')} /></span> : <span className={cx('flex size-6 items-center justify-center rounded transition-opacity duration-200', k.chip, !on && 'opacity-35')}><k.icon className="size-3.5" aria-hidden /></span>}<span><Struck done={!on}>{k.many}</Struck></span>
      </button>) })}</div>
  )
  return (<>
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3">
      {!agenda && <div className="flex w-full items-center gap-1 md:w-auto">
        <h2 aria-live="polite" className="mr-auto font-display text-[1.375rem] font-bold whitespace-nowrap sm:text-2xl md:min-w-52"><span ref={name} className="inline-block">{monthName(day)}</span></h2>
        <IconButton icon={ChevronLeft} label="Previous month" onClick={() => travel(shiftMonth(day, -1))} />
        <Button size="sm" className="min-h-10" onClick={() => travel(today())}>Today</Button>
        <IconButton icon={ChevronRight} label="Next month" onClick={() => travel(shiftMonth(day, 1))} />
      </div>}
      <div className={cx('flex w-full items-center gap-2 md:w-auto', !agenda && 'md:ml-auto')}>
        <Segmented label="View" value={agenda ? 'agenda' : 'month'} onChange={(v) => setParams((p) => { if (v === 'agenda') p.set('view', v); else p.delete('view'); p.set('tab', 'calendar'); return p }, { replace: true })} options={[{ value: 'month', label: 'Month', icon: CalendarDays }, { value: 'agenda', label: 'Agenda', icon: List }]} className="mr-auto md:mr-0" />
        {compact ? <IconButton icon={Download} label="Export calendar file" variant="secondary" onClick={exportIcs} /> : <Button icon={Download} onClick={exportIcs}>Export</Button>}
        {(agenda || !compact) && <Button variant="primary" icon={Plus} onClick={() => setEvent({ due_on: agenda ? now : day })}>New date</Button>}
      </div>
    </div>
    {!(compact && !agenda) && legend}

    {events.loading || tasks.loading || projectRows.loading ? <Skeleton className="h-120" />
      : agenda ? <div key="agenda" className="enter"><Agenda items={visible} held={held} onOpen={openItem} onDone={(i) => void toggleDone(i)} onAdd={() => setEvent({ due_on: now })} /></div>
      : <div key="month" className="enter"><DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={({ active }) => setDragging(active.data.current?.item as Item)} onDragCancel={() => setDragging(null)} onDragEnd={(e) => void drop(e)}>
        <div ref={grid} role="grid" aria-label={monthName(day)} onKeyDown={onKey} className={compact ? 'rounded-2xl border border-line bg-surface p-2 shadow-soft' : 'overflow-hidden rounded-2xl border border-line bg-surface shadow-soft [&_[role=gridcell]:first-child]:border-l-0'}>
          <div role="row" className="grid grid-cols-7">{weeks[0].map((d) => { const f = fromDay(d); return <div key={d} role="columnheader" aria-label={f.toLocaleDateString('en-GB', { weekday: 'long' })} className={cx('py-2 text-sm font-semibold text-ink-2', compact ? 'text-center' : 'px-3')}>{f.toLocaleDateString('en-GB', { weekday: compact ? 'narrow' : 'short' })}</div> })}</div>
          <div className="relative overflow-clip [overflow-clip-margin:0.4rem]"><div ref={sheet} role="rowgroup" className="relative isolate">{compact && <Pill on="[aria-selected=true]" className="-z-1 rounded-lg bg-blush ring-2 ring-accent ring-inset" />}
            {weeks.map((w) => <div key={w[0]} role="row" className="grid grid-cols-7">{w.map((d) => <DayCell key={d} day={d} compact={compact} inMonth={d.slice(0, 7) === month} selected={d === day} isToday={d === now} items={byDay.get(d) ?? []} onPick={pick} onMore={setMore} onOpen={openItem} />)}</div>)}
          </div></div>
        </div>
        <DragOverlay dropAnimation={dropAnimation()}>{dragging && <Overlay item={dragging} />}</DragOverlay>
      </DndContext></div>}

    {compact && !agenda && !events.loading && <section className="mt-5" aria-label="Selected day">
      <div className="mb-2 flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">{formatDay(day, { weekday: true })}</h2><Button size="sm" className="min-h-10" icon={Plus} onClick={() => setEvent({ due_on: day })}>Add</Button></div>
      <div key={day} className="enter">{dayItems.length ? <ul className={LIST}>{dayItems.map((i) => <ItemRow key={i.key} item={i} onOpen={openItem} onDone={(x) => void toggleDone(x)} />)}</ul> : <p className="text-ink-2">Nothing planned for this day.</p>}</div>
      {legend}
    </section>}

    <Dialog open={more !== null} onClose={() => setMore(null)} title={more ? longDay(more) : ''} footer={<Button variant="primary" icon={Plus} onClick={() => { setEvent({ due_on: more! }); setMore(null) }}>Add a date</Button>}>
      <ul className="divide-y divide-line">{moreItems.map((i) => <ItemRow key={i.key} item={i} onOpen={openItem} onDone={(x) => void toggleDone(x)} />)}</ul>
    </Dialog>
    {event && <EventDialog key={'id' in event ? event.id : 'new'} event={event} onClose={() => setEvent(null)} onSaved={travel} onTask={(d) => { setTask({ due_on: d, project_id: event.project_id }); setEvent(null) }} />}
    {task && <TaskDialog key={'id' in task ? task.id : 'new'} task={task} onClose={() => setTask(null)} />}
  </>)
}
function Overlay({ item }: { item: Item }) {
  const k = KIND[item.type]
  return <Held className={cx('flex min-h-6.5 items-center gap-1.5 rounded px-1.5 text-xs font-semibold', k.chip)}><k.icon className="size-3 shrink-0" aria-hidden /><span className="truncate">{item.title}</span></Held>
}

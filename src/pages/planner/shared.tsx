// Things the three planner views share: how each kind of item looks, and the task and event dialogs.
import { defaultDropAnimationSideEffects, type DropAnimation } from '@dnd-kit/core'
import { CalendarDays, Flag, GraduationCap, ListChecks, Ruler, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { EVENT_KIND, TASK_STATUS } from '@/lib/constants'
import { between, createRow, queryClient, refresh, restoreRow, trashRow, updateRow, useRows, type TrashableTable } from '@/lib/db'
import { formatDay, plural, today } from '@/lib/format'
import { calm } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { EventKind, Project, StudioEvent, Task, TaskStatus } from '@/lib/types'
import { Button, cx, Dialog, Field, HangerIcon, Input, ProjectSelect, Segmented, Select, Switch, Textarea, type Icon } from '@/ui'
export { Struck } from '@/pages/collection/moving'
import { isDay, MAX_REPEAT, repeatWeekly } from './calendar'

export const STATUSES: TaskStatus[] = ['todo', 'doing', 'done']
export const PRIORITY: Record<Task['priority'], string> = { low: 'Low', normal: 'Normal', high: 'High' }
export type ItemType = EventKind | 'task' | 'collection'
/** Each kind has its own icon, colour and small mark (`mark` is drawn in the phone calendar, where icons don't fit). */
export const KIND: Record<ItemType, { label: string; many: string; icon: Icon; chip: string; mark: string }> = {
  deadline: { label: 'Deadline', many: 'Deadlines', icon: Flag, chip: 'bg-blush text-accent', mark: 'rotate-45 bg-accent' },
  class: { label: 'Class', many: 'Classes', icon: GraduationCap, chip: 'bg-chalk-soft text-chalk', mark: 'bg-chalk' },
  fitting: { label: 'Fitting', many: 'Fittings', icon: Ruler, chip: 'bg-tape-soft text-tape-ink', mark: 'rounded-full border-2 border-tape-ink' },
  event: { label: 'Event', many: 'Events', icon: CalendarDays, chip: 'bg-sunk text-ink', mark: 'rounded-full bg-ink-2' },
  task: { label: 'Task', many: 'Tasks', icon: ListChecks, chip: 'border border-dashed border-line-strong bg-surface text-ink', mark: 'border border-ink-2' },
  collection: { label: 'Collection due', many: 'Collections', icon: HangerIcon, chip: 'bg-wine text-on-wine', mark: 'h-1 w-3 bg-accent' },
}

export function useMedia(query: string) {
  return useSyncExternalStore((cb) => { const m = matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) }, () => matchMedia(query).matches)
}
export const LIST = 'divide-y divide-line rounded-2xl border border-line bg-surface shadow-soft *:bg-surface *:first:rounded-t-[15px] *:last:rounded-b-[15px]'
export const projectColour = (p: Project | undefined) => p?.palette?.find((s) => /^#[0-9a-f]{3,8}$/i.test(s.hex))?.hex ?? null

// ── Movement ──
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
/** Keeps something just ticked where it was for a moment, so the tick can be seen before it moves on. The map holds it as it was. */
export function useHold<T>(leaving?: (id: string) => void) {
  const [held, setHeld] = useState<ReadonlyMap<string, T>>(new Map())
  const hold = (id: string, was: T) => {
    if (calm() || held.has(id)) return
    setHeld((h) => new Map(h).set(id, was))
    setTimeout(() => { leaving?.(id); setHeld((h) => { const n = new Map(h); n.delete(id); return n }) }, 560)
  }
  return [held, hold] as const
}
/** Slides in from the side she is heading for whenever `at` (a day or month) moves on. */
export function useSlide<T extends HTMLElement>(at: string, by: number) {
  const ref = useRef<T>(null), was = useRef(at)
  useLayoutEffect(() => {
    const way = at > was.current ? by : at < was.current ? -by : 0
    was.current = at
    if (way && !calm()) ref.current?.animate([{ opacity: 0, translate: `${way}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 340, easing: OUT })
  }, [at, by])
  return ref
}
/** A lifeless copy slides out while useSlide brings in what replaces it. Call just before the change; the parent should be `relative` and clip. */
export function slideAway(el: HTMLElement | null, by: number) {
  if (!el || calm()) return
  el.parentElement?.querySelector('[data-left]')?.remove()
  const copy = el.cloneNode(true) as HTMLElement
  copy.inert = true; copy.ariaHidden = 'true'; copy.dataset.left = ''
  copy.querySelectorAll('[data-day]').forEach((n) => n.removeAttribute('data-day'))
  copy.style.cssText = 'position:absolute;inset:0 0 auto'
  el.after(copy)
  copy.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `${by}px 0` }], { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' })
  setTimeout(() => copy.remove(), 200)
}
// What is let go travels to its place, straightening up on the way.
const DROP: DropAnimation = {
  duration: 280, easing: OUT,
  sideEffects: (d) => {
    d.dragOverlay.node.querySelector('[data-held]')?.animate([{ rotate: '1.5deg', scale: '1.03' }, { rotate: '0deg', scale: '1', boxShadow: getComputedStyle(d.active.node).boxShadow }], { duration: 280, easing: OUT, fill: 'forwards' })
    return defaultDropAnimationSideEffects({ styles: { active: { opacity: '0' } } })(d)
  },
}
export const dropAnimation = () => (calm() ? null : DROP)
/** What follows the pointer while something is dragged. The outer box stays square, because that is what gets measured. */
export const Held = ({ className, children }: { className: string; children: ReactNode }) => <div><div data-held className={cx('scale-103 rotate-[1.5deg] cursor-grabbing shadow-float transition-[scale,rotate] duration-200 ease-out starting:scale-100 starting:rotate-0', className)}>{children}</div></div>

/** Several rows at once, with one message and one Undo. */
export async function trashMany(table: TrashableTable, ids: string[], what: string): Promise<number> {
  const at = new Date().toISOString()
  const saved = (await Promise.all(ids.map((id) => updateRow(table, id, { deleted_at: at } as never)))).flatMap((r) => (r ? [r.id] : []))
  refresh(table); void queryClient.invalidateQueries({ queryKey: ['trash'] })
  if (saved.length) toast.ok(`Moved ${plural(saved.length, what)} to the trash`, { label: 'Undo', run: () => void Promise.all(saved.map((id) => restoreRow(table, id))) })
  return saved.length
}

/** Finishing puts a task at the top of Done and stamps the time; un-finishing clears it. */
export function statusPatch(tasks: Task[], task: Pick<Task, 'id' | 'status'>, status: TaskStatus) {
  const first = Math.min(...tasks.filter((t) => t.status === status && t.id !== task.id).map((t) => t.position))
  return { status, position: between(undefined, Number.isFinite(first) ? first : undefined), completed_at: status === 'done' ? new Date().toISOString() : null }
}
export async function moveTask(tasks: Task[], task: Task, status: TaskStatus) {
  if (task.status === status) return
  const before = { status: task.status, position: task.position, completed_at: task.completed_at }
  if (await updateRow('tasks', task.id, statusPatch(tasks, task, status)))
    toast.ok(status === 'done' ? 'Task finished' : `Moved to ${TASK_STATUS[status]}`, { label: 'Undo', run: () => void updateRow('tasks', task.id, before) })
}

/** Round tick used for tasks and events. The button is 40px; the circle is smaller. */
export function DoneButton({ done, title, onClick, className }: { done: boolean; title: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`Done: ${title}`} title={done ? 'Mark as not done' : 'Mark as done'} onClick={onClick} className={cx('group/tick inline-flex size-10 shrink-0 items-center justify-center', className)}>
      <span className={cx('relative isolate flex size-5 items-center justify-center rounded-full border-2 transition-[border-color,color,scale] duration-200 group-active/tick:scale-85', done ? 'border-good text-surface' : 'border-line-strong text-good group-hover/tick:border-good')}>
        <span className={cx('absolute -inset-0.5 -z-1 rounded-full bg-good transition-[scale,opacity] duration-350 ease-spring', !done && 'scale-25 opacity-0')} />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" className="size-3" aria-hidden><path d="m4 12.5 5.5 5.5L20 6.5" pathLength={1} strokeDasharray="1 2" className={cx('transition-[stroke-dashoffset] duration-300 ease-out', done ? 'delay-100 [stroke-dashoffset:0]' : '[stroke-dashoffset:1.12] group-hover/tick:[stroke-dashoffset:0]')} /></svg>
      </span>
    </button>
  )
}

export type TaskDraft = Task | { status?: TaskStatus; due_on?: string | null; project_id?: string | null; priority?: Task['priority'] }
/** The one place a task is added or changed. `short` is how it looks on a collection's own page, where the collection is known and the menu beside the task deletes it. */
export function TaskDialog({ task, short = false, onClose }: { task: TaskDraft; short?: boolean; onClose: () => void }) {
  const { rows } = useRows('tasks')
  const old = 'id' in task ? task : null
  const [title, setTitle] = useState(old?.title ?? ''), [notes, setNotes] = useState(old?.notes ?? ''), [due, setDue] = useState(task.due_on ?? '')
  const [priority, setPriority] = useState<Task['priority']>(task.priority ?? 'normal'), [project, setProject] = useState(task.project_id ?? null), [status, setStatus] = useState<TaskStatus>(task.status ?? 'todo')
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (busy) return
    if (!title.trim()) return setError('Give the task a name.')
    setBusy(true)
    const values = { title: title.trim(), notes: notes.trim(), due_on: due || null, priority, project_id: project }
    const { position, ...moved } = statusPatch(rows, old ?? { id: '', status }, status)
    // The list on a collection's page is in order of place too, so a task keeps its place there.
    const row = old
      ? await updateRow('tasks', old.id, { ...values, ...(status !== old.status && { ...moved, ...(!short && { position }) }) })
      : await createRow('tasks', { ...values, ...moved, position })
    setBusy(false)
    if (row) { toast.ok(old ? 'Task saved' : 'Task added'); onClose() }
  }
  const fields = {
    title: <Field label={short ? 'Task' : 'What needs doing?'} error={error} className={short ? undefined : 'sm:col-span-2'}><Input autoFocus={!old} value={title} maxLength={300} onChange={(e) => { setTitle(e.target.value); setError(null) }} placeholder={short ? undefined : 'Cut the lining'} /></Field>,
    notes: <Field label="Notes" optional className={short ? undefined : 'sm:col-span-2'}><Textarea rows={short ? 4 : 3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>,
    due: <Field label="Due" optional><Input type="date" max="9999-12-31" value={due} onChange={(e) => setDue(e.target.value)} /></Field>,
    priority: <Field label="Priority"><Select value={priority} onChange={(e) => setPriority(e.target.value as Task['priority'])}>{(short ? (['low', 'normal', 'high'] as const) : (['high', 'normal', 'low'] as const)).map((p) => <option key={p} value={p}>{PRIORITY[p]}</option>)}</Select></Field>,
    status: <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS[s]}</option>)}</Select></Field>,
  }
  return (
    <Dialog open onClose={onClose} title={old ? 'Edit task' : 'New task'} size={short ? 'sm' : undefined} onSubmit={() => void save()} footer={<>
      {old && !short && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad!" disabled={busy} onClick={() => { onClose(); void trashRow('tasks', old.id, old.title) }}>Delete</Button>}
      <Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{old ? 'Save task' : 'Add task'}</Button></>}>
      {short ? <div className="space-y-4">{fields.title}{fields.due}<div className="grid grid-cols-2 gap-3">{fields.status}{fields.priority}</div>{fields.notes}</div>
        : <div className="grid gap-4 sm:grid-cols-2">{fields.title}{fields.notes}{fields.due}{fields.priority}<Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field>{fields.status}</div>}
    </Dialog>
  )
}

export type EventDraft = StudioEvent | { due_on: string; project_id?: string | null }
export function EventDialog({ event, onClose, onSaved, onTask }: { event: EventDraft; onClose: () => void; onSaved?: (day: string) => void; onTask?: (day: string) => void }) {
  const old = 'id' in event ? event : null
  const [title, setTitle] = useState(old?.title ?? ''), [detail, setDetail] = useState(old?.detail ?? ''), [day, setDay] = useState(event.due_on), [time, setTime] = useState(old?.due_time?.slice(0, 5) ?? '')
  const [kind, setKind] = useState<EventKind>(old?.kind ?? 'deadline'), [project, setProject] = useState(event.project_id ?? null), [done, setDone] = useState(old?.done ?? false)
  const [repeat, setRepeat] = useState(false), [weeks, setWeeks] = useState('10')
  const [busy, setBusy] = useState(false), [errors, setErrors] = useState<{ title?: string; day?: string; weeks?: string }>({})
  const added = useRef(new Map<string, string>()) // day -> id, so trying again after a failure never adds a class twice
  const repeating = !old && kind === 'class' && repeat
  const count = Number(weeks), countOk = Number.isInteger(count) && count >= 2 && count <= MAX_REPEAT
  const days = !isDay(day) ? [] : repeating ? (countOk ? repeatWeekly(day, count) : []) : [day]
  const save = async () => {
    if (busy) return
    const wrong = { title: title.trim() ? undefined : 'Give it a name.', day: isDay(day) ? undefined : 'Choose a date.', weeks: repeating && !countOk ? `Enter a whole number from 2 to ${MAX_REPEAT}.` : undefined }
    setErrors(wrong)
    if (wrong.title || wrong.day || wrong.weeks) return
    setBusy(true)
    const values = { title: title.trim(), detail: detail.trim() || null, due_time: time || null, kind, project_id: project }
    if (old) {
      const row = await updateRow('deadlines', old.id, { ...values, due_on: day, done })
      setBusy(false)
      if (row) { toast.ok(`${EVENT_KIND[kind]} saved`); onSaved?.(day); onClose() }
      return
    }
    await Promise.all(days.filter((d) => !added.current.has(d)).map(async (d) => { const row = await createRow('deadlines', { ...values, due_on: d, done: false }); if (row) added.current.set(d, row.id) }))
    setBusy(false)
    const ids = days.flatMap((d) => added.current.get(d) ?? [])
    if (ids.length < days.length) { if (days.length > 1 && ids.length) toast.error(`Added ${ids.length} of ${days.length} classes. Try again to add the rest.`); return }
    toast.ok(days.length > 1 ? `${days.length} classes added` : `${EVENT_KIND[kind]} added`, days.length > 1 ? { label: 'Undo', run: () => void trashMany('deadlines', ids, 'date') } : undefined)
    onSaved?.(day); onClose()
  }
  return (
    <Dialog open onClose={onClose} title={old ? `Edit ${EVENT_KIND[old.kind].toLowerCase()}` : 'New date'} onSubmit={() => void save()} footer={<>
      {old && <Button variant="ghost" icon={Trash2} className="mr-auto text-bad!" disabled={busy} onClick={() => { onClose(); void trashRow('deadlines', old.id, old.title) }}>Delete</Button>}
      {!old && onTask && <Button variant="ghost" className="mr-auto" onClick={() => onTask(isDay(day) ? day : today())}>Add a task instead</Button>}
      <Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{old ? 'Save changes' : repeating && countOk ? `Add ${count} classes` : `Add ${EVENT_KIND[kind].toLowerCase()}`}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Segmented label="Kind" value={kind} onChange={setKind} options={(Object.keys(EVENT_KIND) as EventKind[]).map((k) => ({ value: k, label: EVENT_KIND[k] }))} /></div>
        <Field label="What is it?" error={errors.title} className="sm:col-span-2"><Input autoFocus={!old} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} placeholder={{ deadline: 'Final submission', class: 'Draping', fitting: 'Second fitting', event: 'Graduate show' }[kind]} /></Field>
        <Field label="Date" error={errors.day}><Input type="date" max="9999-12-31" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        <Field label="Time" optional><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        {!old && kind === 'class' && <div className="enter space-y-4 rounded-xl bg-sunk/60 p-4 sm:col-span-2">
          <Switch label="Repeat every week" checked={repeat} onChange={setRepeat} />
          {repeat && <Field className="enter" label="How many weeks" error={errors.weeks} hint={days.length > 1 ? `Adds ${days.length} classes, from ${formatDay(days[0], { weekday: true })} to ${formatDay(days.at(-1), { weekday: true })}. Each one can be moved or deleted by itself.` : `Up to ${MAX_REPEAT}.`}><Input type="number" inputMode="numeric" min={2} max={MAX_REPEAT} step={1} value={weeks} onChange={(e) => setWeeks(e.target.value)} className="max-w-28" /></Field>}
        </div>}
        <Field label="Collection" optional className="sm:col-span-2"><ProjectSelect value={project} onChange={setProject} /></Field>
        <Field label="Details" optional className="sm:col-span-2"><Textarea rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Room, what to bring, who's coming" /></Field>
        {old && <div className="sm:col-span-2"><Switch label="Done" checked={done} onChange={setDone} /></div>}
      </div>
    </Dialog>
  )
}

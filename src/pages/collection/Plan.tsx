import { CalendarPlus, Pencil, Play, Plus, Square, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { clock, useNow, useTimer } from '@/app/Timer'
import { EVENT_KIND } from '@/lib/constants'
import { createRow, destroyRow, trashRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { duration, formatDay, formatTime, toDay } from '@/lib/format'
import { useCount } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { EventKind, Project, StudioEvent, Task } from '@/lib/types'
import { Button, Chip, confirm, cx, Dialog, DueChip, ErrorState, Field, IconButton, Input, Menu, Panel, Select, Skeleton, Textarea } from '@/ui'
import { GlideList, letLeave, Struck, useHold } from './moving'
import { byPosition, ofProject } from './shared'

export function Plan({ project }: { project: Project }) {
  return <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]"><Tasks project={project} /><div className="min-w-0 space-y-5"><Dates project={project} /><Hours project={project} /></div></div>
}
const CHECK = 'size-5 shrink-0 cursor-pointer accent-(--wine)'

function Tasks({ project }: { project: Project }) {
  const { rows, loading, error, retry } = useRows('tasks')
  const [title, setTitle] = useState(''), [due, setDue] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState<Task | null>(null)
  const [held, hold] = useHold()
  const mine = ofProject(rows, project).sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || byPosition(a, b))
  const open = mine.filter((t) => t.status !== 'done' || held.has(t.id)), done = mine.filter((t) => t.status === 'done' && !held.has(t.id)).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  const add = async () => {
    if (!title.trim()) return
    setBusy(true)
    const row = await createRow('tasks', { project_id: project.id, title: title.trim(), due_on: due || null, position: Math.max(0, ...rows.map((t) => t.position)) + 1 })
    setBusy(false)
    if (row) { setTitle(''); setDue(''); toast.ok('Task added') }
  }
  const row = (t: Task) => (
    <li key={t.id} data-flip={t.id} className="flex items-center gap-2.5 bg-surface py-1.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1"><label className="flex min-h-10 min-w-0 flex-[1_1_11rem] cursor-pointer items-center gap-3">
        <input type="checkbox" className={CHECK} checked={t.status === 'done'} onChange={(e) => { if (e.target.checked) hold(t.id, () => letLeave(t.id)); void updateRow('tasks', t.id, e.target.checked ? { status: 'done', completed_at: new Date().toISOString() } : { status: 'todo', completed_at: null }) }} />
        <span className={cx('min-w-0 font-medium break-words transition-colors duration-300', t.status === 'done' && 'text-ink-2')}><Struck done={t.status === 'done'}>{t.title}</Struck></span>
      </label>
      {t.status !== 'done' && (t.status === 'doing' || t.priority === 'high' || t.due_on) && <span className="flex flex-wrap gap-2 max-sm:w-full max-sm:pb-1 max-sm:pl-8">{t.status === 'doing' && <Chip tone="chalk">Doing</Chip>}{t.priority === 'high' && <Chip tone="wine">High priority</Chip>}<DueChip day={t.due_on} /></span>}</div>
      <Menu label={`Options for ${t.title}`} items={[{ label: 'Edit task', icon: Pencil, onSelect: () => setEditing(t) }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(t.id); void trashRow('tasks', t.id, t.title) } }]} />
    </li>
  )
  return (
    <Panel title="Tasks">
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void add() }}>
        <Input aria-label="New task" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Cut the lining" className="min-w-40 flex-[3_1_10rem]" />
        <Input aria-label="Due date for the new task" type="date" value={due} onChange={(e) => setDue(e.target.value)} className="flex-[1_1_9rem]" />
        <Button type="submit" icon={Plus} busy={busy} disabled={!title.trim()} className="max-sm:flex-1">Add task</Button>
      </form>
      {loading ? <Skeleton className="h-32" /> : error && !mine.length ? <ErrorState message={error} retry={retry} /> : (<>
        {open.length ? <GlideList className="divide-y divide-line">{open.map(row)}</GlideList> : <p className="fade-in py-3 text-ink-2">{done.length ? 'Everything is done.' : 'Nothing to do yet. Add the first task above.'}</p>}
        {done.length > 0 && <details className="group mt-3 border-t border-line pt-2"><summary className="min-h-10 rounded-md py-2 font-semibold text-ink-2 transition-colors duration-200 hover:text-ink">Done (<span key={done.length} className="pop-in inline-block tabular-nums">{done.length}</span>)</summary><div className="group-open:[animation:enter_0.32s_var(--ease-out)]"><GlideList className="divide-y divide-line">{done.map(row)}</GlideList></div></details>}
      </>)}
      {editing && <TaskDialog task={editing} onClose={() => setEditing(null)} />}
    </Panel>
  )
}

function TaskDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const [v, setV] = useState({ title: task.title, due_on: task.due_on ?? '', priority: task.priority, status: task.status, notes: task.notes ?? '' })
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (!v.title.trim()) { setError('Give the task a name.'); return }
    setBusy(true)
    const row = await updateRow('tasks', task.id, { ...v, title: v.title.trim(), due_on: v.due_on || null, completed_at: v.status === 'done' ? (task.completed_at ?? new Date().toISOString()) : null })
    setBusy(false)
    if (row) { toast.ok('Task saved'); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title="Edit task" size="sm" onSubmit={() => void save()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Save task</Button></>}>
      <div className="space-y-4">
        <Field label="Task" error={error}><Input value={v.title} onChange={(e) => { setV({ ...v, title: e.target.value }); setError(null) }} /></Field>
        <Field label="Due" optional><Input type="date" value={v.due_on} onChange={(e) => setV({ ...v, due_on: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status"><Select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Task['status'] })}><option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option></Select></Field>
          <Field label="Priority"><Select value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value as Task['priority'] })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select></Field>
        </div>
        <Field label="Notes" optional><Textarea value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}

function Dates({ project }: { project: Project }) {
  const { rows, loading, error, retry } = useRows('deadlines')
  const [editing, setEditing] = useState<StudioEvent | 'new' | null>(null), [held, hold] = useHold()
  const last = (d: StudioEvent) => Number(d.done && !held.has(d.id))
  const mine = ofProject(rows, project).sort((a, b) => last(a) - last(b) || a.due_on.localeCompare(b.due_on) || (a.due_time ?? '').localeCompare(b.due_time ?? ''))
  return (
    <Panel title="Dates" action={<Button size="sm" icon={CalendarPlus} onClick={() => setEditing('new')}>Add date</Button>}>
      {loading ? <Skeleton className="h-24" /> : error && !mine.length ? <ErrorState message={error} retry={retry} /> : !mine.length ? <p className="text-ink-2">No dates yet. Add fittings, crits and hand-ins so they show in your planner.</p> : (
        <GlideList className="divide-y divide-line">{mine.map((d) => (
          <li key={d.id} data-flip={d.id} className="flex items-center gap-2.5 bg-surface py-1.5">
            <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" className={CHECK} aria-label={`${d.title} is done`} checked={d.done} onChange={(e) => { if (e.target.checked) hold(d.id); void updateRow('deadlines', d.id, { done: e.target.checked }) }} />
              <span className="min-w-0"><span className={cx('block font-medium break-words transition-colors duration-300', d.done && 'text-ink-2')}><Struck done={d.done}>{d.title}</Struck></span><span className="block text-sm text-ink-2">{EVENT_KIND[d.kind]}, {formatDay(d.due_on, { weekday: true })}{d.due_time && ` at ${formatTime(d.due_time)}`}</span></span>
            </label>
            {!d.done && <DueChip day={d.due_on} />}
            <Menu label={`Options for ${d.title}`} items={[{ label: 'Edit date', icon: Pencil, onSelect: () => setEditing(d) }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(d.id); void trashRow('deadlines', d.id, d.title) } }]} />
          </li>
        ))}</GlideList>
      )}
      {editing && <DateDialog project={project} event={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Panel>
  )
}

function DateDialog({ project, event, onClose }: { project: Project; event: StudioEvent | null; onClose: () => void }) {
  const [v, setV] = useState({ title: event?.title ?? '', kind: event?.kind ?? ('deadline' as EventKind), due_on: event?.due_on ?? '', due_time: event?.due_time?.slice(0, 5) ?? '', detail: event?.detail ?? '' })
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false)
  const save = async () => {
    setTried(true)
    if (!v.title.trim() || !v.due_on) return
    setBusy(true)
    const values = { ...v, title: v.title.trim(), due_time: v.due_time || null, detail: v.detail.trim() || null }
    const row = event ? await updateRow('deadlines', event.id, values) : await createRow('deadlines', { ...values, project_id: project.id })
    setBusy(false)
    if (row) { toast.ok(event ? 'Date saved' : 'Date added'); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title={event ? 'Edit date' : 'Add a date'} size="sm" onSubmit={() => void save()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{event ? 'Save date' : 'Add date'}</Button></>}>
      <div className="space-y-4">
        <Field label="What is it?" error={tried && !v.title.trim() ? 'Give it a name.' : null}><Input autoFocus={!event} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="First toile fitting" /></Field>
        <Field label="Kind"><Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as EventKind })}>{Object.entries(EVENT_KIND).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day" error={tried && !v.due_on ? 'Choose a day.' : null}><Input type="date" value={v.due_on} onChange={(e) => setV({ ...v, due_on: e.target.value })} /></Field>
          <Field label="Time" optional><Input type="time" value={v.due_time} onChange={(e) => setV({ ...v, due_time: e.target.value })} /></Field>
        </div>
        <Field label="Details" optional><Textarea rows={3} value={v.detail} onChange={(e) => setV({ ...v, detail: e.target.value })} /></Field>
      </div>
    </Dialog>
  )
}

function Hours({ project }: { project: Project }) {
  const { rows, loading, error, retry } = useRows('time_entries')
  const { running, start, stop } = useTimer()
  const projects = useProjectMap()
  const here = running?.project_id === project.id
  const now = useNow(here)
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [all, setAll] = useState(false)
  const mine = rows.filter((t) => t.project_id === project.id)
  const length = (t: (typeof mine)[number]) => Math.max(0, (t.ended_at ? Date.parse(t.ended_at) : now) - Date.parse(t.started_at)) || 0
  const total = mine.reduce((sum, t) => sum + length(t), 0)
  const logged = mine.filter((t) => t.ended_at), counted = useCount(loading ? 0 : 1)
  const begin = async () => { setBusy(true); const row = await start(project.id, note.trim()); setBusy(false); if (row) { setNote(''); toast.ok('Timer started') } }
  const end = async () => { setBusy(true); await stop(); setBusy(false) }
  const remove = async (t: (typeof mine)[number]) => { if (await confirm({ title: 'Delete this time?', body: `${duration(length(t))} on ${formatDay(toDay(new Date(t.started_at)))} will be gone for good.`, action: 'Delete time' })) { if (await destroyRow('time_entries', t.id)) toast.ok('Time deleted') } }
  return (
    <Panel title="Hours">
      {loading ? <Skeleton className="h-24" /> : error && !rows.length ? <ErrorState message={error} retry={retry} /> : (<>
        <p className="flex items-baseline gap-2"><span className="font-display text-3xl font-bold tabular-nums">{duration(total * counted)}</span><span className="text-ink-2">logged on this collection</span></p>
        {here ? <div className="relative isolate mt-4 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-lg px-3 pt-3.5 pb-2.5 text-[#2a1019]"><span aria-hidden className="tape-in absolute inset-0 -z-1 bg-tape bg-[image:repeating-linear-gradient(90deg,rgb(42_16_25/0.45)_0_1px,transparent_1px_12px)] bg-size-[100%_5px] bg-repeat-x" /><span className="fade-in min-w-0 [animation-delay:0.15s]"><span className="block text-lg font-bold tabular-nums">{clock(now - Date.parse(running!.started_at))}</span>{running!.note && <span className="block truncate text-sm">{running!.note}</span>}</span><Button icon={Square} busy={busy} onClick={() => void end()}>Stop timer</Button></div>
          : running ? <div className="enter mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-tape-soft px-3 py-2 text-tape-ink"><span className="min-w-0 flex-1">The timer is running for {projects.get(running.project_id ?? '')?.title ?? 'something else'}.</span><Button size="sm" icon={Square} busy={busy} onClick={() => void end()}>Stop it</Button></div>
          : <form className="fade-in mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void begin() }}><Input aria-label="What are you working on?" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sewing the bodice" className="min-w-36 flex-[1_1_9rem]" /><Button type="submit" variant="primary" icon={Play} busy={busy}>Start timer</Button></form>}
        {logged.length > 0 && <GlideList className="mt-4 divide-y divide-line border-t border-line">{(all ? logged : logged.slice(0, 4)).map((t) => (
          <li key={t.id} data-flip={t.id} className="flex items-center gap-3 bg-surface py-1"><span className="min-w-0 flex-1 truncate">{t.note || 'Studio time'}</span><span className="text-sm whitespace-nowrap text-ink-2">{formatDay(toDay(new Date(t.started_at)))}</span><span className="w-18 text-right font-semibold whitespace-nowrap tabular-nums">{duration(length(t))}</span><IconButton icon={X} label={`Delete ${duration(length(t))} of ${t.note || 'studio time'}`} onClick={() => void remove(t)} /></li>
        ))}</GlideList>}
        {logged.length > 4 && <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${logged.length}`}</Button>}
      </>)}
    </Panel>
  )
}

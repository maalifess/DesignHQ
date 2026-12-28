import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, MeasuringStrategy, MouseSensor, pointerWithin, TouchSensor, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragOverEvent, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, Columns3, GripVertical, List, ListTodo, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TASK_STATUS } from '@/lib/constants'
import { between, createRow, trashRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { plural, today } from '@/lib/format'
import { calm, fadeAway, useGlide, useStagger } from '@/lib/motion'
import { useNewParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Project, Task, TaskStatus } from '@/lib/types'
import { Button, confirm, cx, DueChip, EmptyState, ErrorState, Filters, IconButton, Menu, SearchInput, Segmented, Select, Skeleton, type MenuItem } from '@/ui'
import { dueGroup, type DueGroup } from './calendar'
import { DoneButton, dropAnimation, Held, LIST, moveTask, PRIORITY, projectColour, statusPatch, STATUSES, Struck, TaskDialog, trashMany, useHold, useMedia, type TaskDraft } from './shared'

type Cols = Record<TaskStatus, string[]>
const DONE_LIMIT = 20
const byPosition = (a: Task, b: Task) => a.position - b.position || a.id.localeCompare(b.id)
const finishedAt = (t: Task) => t.completed_at ?? t.updated_at
const colOf = (cols: Cols, id: UniqueIdentifier) => STATUSES.find((s) => s === id) ?? STATUSES.find((s) => cols[s].includes(String(id)))

export function ProjectTag({ project }: { project: Project | undefined }) {
  if (!project) return null
  const hex = projectColour(project)
  return <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-xs font-medium text-ink-2">{hex && <span aria-hidden className="size-2.5 shrink-0 rounded-xs border border-ink/20" style={{ background: hex }} />}<span className="truncate">{project.title}</span></span>
}
const Priority = ({ value }: { value: Task['priority'] }) => value === 'normal' ? null
  : <span className={cx('inline-flex items-center gap-1 text-xs font-semibold', value === 'high' ? 'text-bad' : 'text-ink-2')}>{value === 'high' ? <ChevronsUp className="size-3.5" aria-hidden /> : <ChevronsDown className="size-3.5" aria-hidden />}{PRIORITY[value]}</span>

const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-task="${id}"]`)
/** A number that pops when it changes. */
const Tally = ({ n }: { n: number }) => <span key={n} className="pop-in inline-block font-sans text-sm font-semibold text-ink-2 tabular-nums">{n}</span>

interface CardProps { task: Task; project: Project | undefined; /** Ticked a moment ago and about to move on. */ held?: boolean; onEdit: (t: Task) => void; onMove: (t: Task, s: TaskStatus) => void; onDelete: (t: Task) => void; menu?: (MenuItem | false)[]; handle?: ReactNode }
function CardBody({ task, project, held, onEdit, onMove, onDelete, menu = [], handle }: CardProps) {
  const done = task.status === 'done', brief = done && !held
  return (
    <div className="flex items-start">
      <DoneButton done={done} title={task.title} onClick={() => onMove(task, done ? 'todo' : 'done')} />
      <div className="min-w-0 flex-1 py-2">
        <button type="button" onClick={() => onEdit(task)} className={cx('tap block w-full text-left font-semibold transition-colors duration-300 hover:underline', done && 'text-ink-2')}><span className="line-clamp-3 break-words"><Struck done={done}>{task.title}</Struck></span></button>
        {task.notes && !brief && <p className="mt-0.5 line-clamp-2 text-sm break-words text-ink-2">{task.notes}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 empty:hidden">{!brief && <DueChip day={task.due_on} />}<Priority value={task.priority} /><ProjectTag project={project} /></div>
      </div>
      <Menu label={`More for ${task.title}`} items={[
        { label: 'Edit', icon: Pencil, onSelect: () => onEdit(task) },
        ...STATUSES.filter((s) => s !== task.status).map((s) => ({ label: `Move to ${TASK_STATUS[s]}`, icon: Columns3, onSelect: () => onMove(task, s) })),
        ...menu, { label: 'Delete', icon: Trash2, danger: true, onSelect: () => onDelete(task) },
      ]} />
      {handle}
    </div>
  )
}
const GRIP = '-ml-1.5 hidden h-10 w-7 shrink-0 items-center justify-center rounded-md text-ink-2 md:inline-flex'
const CARD = 'rounded-xl border border-line bg-raised'
function SortableCard(props: CardProps & { col: TaskStatus }) {
  const { task, col } = props
  const s = useSortable({ id: task.id, data: { col } })
  return ( // The whole card drags by mouse or long press; the grip is the keyboard's way in.
    <li ref={s.setNodeRef} data-task={task.id} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }} {...s.listeners} className={cx(CARD, 'lift touch-manipulation shadow-soft select-none [-webkit-touch-callout:none]', s.isDragging && 'opacity-35')}>
      <CardBody {...props} handle={<button ref={s.setActivatorNodeRef} type="button" {...s.attributes} aria-label={`Drag ${task.title}`} title="Drag to move" className={cx(GRIP, 'cursor-grab transition-colors duration-200 hover:bg-sunk')}><GripVertical className="size-4" aria-hidden /></button>} />
    </li>
  )
}
function QuickAdd({ status, onAdd }: { status: TaskStatus; onAdd: (title: string, status: TaskStatus) => Promise<boolean> }) {
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <form className="flex gap-1.5" onSubmit={async (e) => { e.preventDefault(); const t = title.trim(); if (!t || busy) return input.current?.focus(); setBusy(true); const ok = await onAdd(t, status); setBusy(false); if (ok) setTitle((now) => (now.trim() === t ? '' : now)); input.current?.focus() }}>
      <input ref={input} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} aria-label={`Add a task to ${TASK_STATUS[status]}`} placeholder="Add a task" className="control min-w-0 flex-1" />
      <IconButton type="submit" icon={Plus} label={`Add to ${TASK_STATUS[status]}`} variant="secondary" disabled={busy} />
    </form>
  )
}
function Column({ status, count, ids, children, header, footer, add }: { status: TaskStatus; count: number; ids: string[]; children: ReactNode; header?: ReactNode; footer?: ReactNode; add: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status }), first = useStagger()
  return (
    <section ref={setNodeRef} aria-label={TASK_STATUS[status]} className={cx('flex min-w-0 flex-col gap-3 p-3 transition-colors duration-200 md:min-h-96 md:p-4', isOver && 'bg-chalk-soft/50')}>
      <div className={cx('min-h-10 items-center justify-between gap-2 md:flex', header ? 'flex' : 'hidden')}><h2 className="font-display text-xl font-bold">{TASK_STATUS[status]} <Tally n={count} /></h2>{header}</div>
      {add}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}><ul className={cx('space-y-2', first)}>{children}</ul></SortableContext>
      {ids.length === 0 && <p className="fade-in px-1 py-3 text-sm text-ink-2">{{ todo: 'Nothing waiting. Add what comes next.', doing: 'Nothing on the table right now.', done: 'Finished tasks land here.' }[status]}</p>}
      {footer}
    </section>
  )
}
// Prefer the card under the pointer, then the nearest card in the column under it, then the empty column.
const isCol = (id: UniqueIdentifier) => STATUSES.includes(id as TaskStatus)
const middle = (r: { left: number; width: number }) => r.left + r.width / 2
const collide: CollisionDetection = (args) => {
  let col: UniqueIdentifier | undefined
  if (args.pointerCoordinates) {
    const hits = pointerWithin(args), cards = hits.filter((h) => !isCol(h.id))
    if (cards.length) return cards
    col = hits[0]?.id
  } else { // moved with the keyboard
    const x = middle(args.collisionRect)
    col = args.droppableContainers.find((c) => { const r = args.droppableRects.get(c.id); return isCol(c.id) && r && x >= r.left && x <= r.right })?.id
  }
  if (!col) return []
  const near = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => c.data.current?.col === col) })
  return near.length ? near : [{ id: col }]
}
/** Up and down step one card at a time; left and right step one column, even into an empty one. */
const keyboardStep: KeyboardCoordinateGetter = (event, { context: { collisionRect: box, droppableContainers, droppableRects } }) => {
  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.code]
  if (!step || !box) return
  event.preventDefault()
  const all = droppableContainers.getEnabled().flatMap((c) => { const rect = droppableRects.get(c.id); return rect ? [{ id: c.id, col: c.data.current?.col as TaskStatus | undefined, rect }] : [] })
  const columns = all.filter((c) => isCol(c.id)).sort((a, b) => a.rect.left - b.rect.left)
  const here = columns.findIndex((c) => middle(box) >= c.rect.left && middle(box) <= c.rect.right)
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
    const to = columns[here + step]?.rect
    return to && { x: middle(to) - box.width / 2, y: Math.max(to.top, Math.min(box.top, to.bottom - box.height)) }
  }
  const mid = (r: { top: number; height: number }) => r.top + r.height / 2
  const slots = all.filter((c) => c.col === columns[here]?.id).sort((a, b) => a.rect.top - b.rect.top)
  const now = slots.reduce((best, s, i) => (Math.abs(mid(s.rect) - mid(box)) < Math.abs(mid(slots[best].rect) - mid(box)) ? i : best), 0)
  const to = slots[now + step]?.rect
  return to && { x: box.left, y: mid(to) - box.height / 2 }
}

const GROUPS: { id: DueGroup; label: string }[] = [{ id: 'late', label: 'Late' }, { id: 'today', label: 'Today' }, { id: 'week', label: 'Next 7 days' }, { id: 'later', label: 'Later' }, { id: 'none', label: 'No date' }]
function TaskList({ tasks, held, projects, onNew, ...does }: { tasks: Task[]; held: ReadonlyMap<string, Task>; projects: Map<string, Project>; onNew: () => void } & Pick<CardProps, 'onEdit' | 'onMove' | 'onDelete'>) {
  const glide = useGlide<HTMLDivElement>(), first = useStagger()
  const now = today(), seat = (t: Task) => held.get(t.id) ?? t, open = tasks.filter((t) => seat(t).status !== 'done')
  if (!open.length) return <EmptyState icon={ListTodo} title="Nothing left to do" action={<Button variant="primary" icon={Plus} onClick={onNew}>Add a task</Button>}>Every task is finished. Add the next one when you are ready.</EmptyState>
  return (
    <div ref={glide} className={cx('relative space-y-7', first)}>{GROUPS.map((g) => {
      const list = open.filter((t) => dueGroup(t.due_on, now) === g.id).sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? '') || byPosition(seat(a), seat(b)))
      return list.length > 0 && <section key={g.id} aria-label={g.label}>
        <h2 data-flip={g.id} className={cx('mb-2 font-display text-xl font-bold', g.id === 'late' && 'text-bad')}>{g.label} <Tally n={list.length} /></h2>
        <ul className={LIST}>{list.map((t) => <li key={t.id} data-task={t.id} data-flip={t.id} className="px-1"><CardBody task={t} held={held.has(t.id)} project={projects.get(t.project_id ?? '')} {...does} /></li>)}</ul>
      </section>
    })}</div>
  )
}

export function TaskBoard() {
  const { rows, loading, error, retry } = useRows('tasks')
  const projects = useProjectMap()
  const [params, setParams] = useSearchParams()
  const list = params.get('view') === 'list'
  const phone = useMedia('(max-width: 767px)')
  const [editing, setEditing] = useState<TaskDraft | null>(null)
  const [search, setSearch] = useState(''), [project, setProject] = useState(''), [priority, setPriority] = useState('')
  const [phoneCol, setPhoneCol] = useState<TaskStatus>('todo'), [all, setAll] = useState(false)
  // `down` is a card just let go. It keeps its new place until the saved order catches up, a moment later.
  const [drag, setDrag] = useState<{ id: string; cols: Cols; down?: boolean } | null>(null)
  useEffect(() => { if (!drag?.down) return; const t = setTimeout(() => setDrag(null), 80); return () => clearTimeout(t) }, [drag])
  useNewParam((id) => setEditing({ project_id: id }))

  const byId = useMemo(() => new Map(rows.map((t) => [t.id, t])), [rows])
  // A new task starts with the filters she is looking through, so it doesn't vanish the moment it is added.
  const draft = (): TaskDraft => ({ project_id: project && project !== 'none' ? project : null, ...(priority && { priority: priority as Task['priority'] }) })
  const q = search.trim().toLowerCase(), filtering = Boolean(q || project || priority)
  const shown = useMemo(() => rows.filter((t) => !t.deleted_at && (!q || `${t.title}\n${t.notes}`.toLowerCase().includes(q)) && (!project || (t.project_id ?? 'none') === project) && (!priority || t.priority === priority)).sort(byPosition), [rows, q, project, priority])
  const board = useRef<HTMLDivElement>(null), spots = useRef<ReturnType<typeof look> | null>(null)
  const look = () => new Map([...(board.current?.querySelectorAll<HTMLElement>('[data-task]') ?? [])].map((el) => [el.dataset.task!, { el, x: el.offsetLeft, y: el.offsetTop }]))
  /** Call just before a tick, a menu or a filter rearranges the board, and the cards glide to their new places. Dragging never calls it: dragged cards move themselves. */
  const rearrange = () => { spots.current = look() }
  const leave = (id: string) => { rearrange(); if (list || phone) fadeAway(cardOf(id), 'item') }
  const [held, hold] = useHold<Task>(leave)
  const done = useMemo(() => shown.filter((t) => (held.get(t.id) ?? t).status === 'done'), [shown, held])
  const base = useMemo<Cols>(() => {
    const seat = (t: Task) => held.get(t.id) ?? t
    const recent = all || done.length <= DONE_LIMIT ? null : new Set([...done].sort((a, b) => finishedAt(b).localeCompare(finishedAt(a))).slice(0, DONE_LIMIT).map((t) => t.id))
    const ids = (s: TaskStatus) => shown.filter((t) => seat(t).status === s && (s !== 'done' || !recent || recent.has(t.id))).sort((a, b) => byPosition(seat(a), seat(b))).map((t) => t.id)
    return { todo: ids('todo'), doing: ids('doing'), done: ids('done') }
  }, [shown, done, all, held])
  const cols = drag?.cols ?? base
  useLayoutEffect(() => {
    const old = spots.current
    spots.current = null
    if (!old?.size || drag || calm()) return
    for (const [id, to] of look()) {
      const from = old.get(id), move = from ? [{ translate: `${from.x - to.x}px ${from.y - to.y}px` }, { translate: '0 0' }] : [{ opacity: 0, scale: '0.96' }, { opacity: 1, scale: '1' }]
      if (!from || from.x !== to.x || from.y !== to.y) to.el.animate(move, { duration: from ? 420 : 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    }
  }, [cols]) // eslint-disable-line react-hooks/exhaustive-deps

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardStep }),
  )
  const name = (id: UniqueIdentifier) => byId.get(String(id))?.title ?? 'task'
  const place = (id: UniqueIdentifier) => { const c = colOf(cols, id); return c ? TASK_STATUS[c] : 'the board' }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${name(active.id)}. Use the arrow keys to move it, space to drop, escape to cancel.`,
    onDragOver: ({ active, over }) => over ? `${name(active.id)} is in ${place(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) => over ? `Dropped ${name(active.id)} in ${place(over.id)}.` : `${name(active.id)} was not moved.`,
    onDragCancel: ({ active }) => `${name(active.id)} was not moved.`,
  }
  const reorder = (id: string, to: TaskStatus, ids: string[]) => {
    const task = byId.get(id), i = ids.indexOf(id)
    if (!task || i < 0) return
    const before = byId.get(ids[i - 1])?.position, after = byId.get(ids[i + 1])?.position
    const status = to !== task.status && { status: to, completed_at: to === 'done' ? new Date().toISOString() : null }
    const position = between(before, after)
    if ((before === undefined || position > before) && (after === undefined || position < after)) return void updateRow('tasks', id, { position, ...status })
    // The neighbours share a position, or are too close to fit between: number the column afresh.
    const whole = ids.length === cols[to].length && !filtering ? ids : [...ids, ...rows.filter((t) => t.status === to && !ids.includes(t.id)).sort(byPosition).map((t) => t.id)]
    whole.forEach((x, n) => { if (x === id || byId.get(x)?.position !== n + 1) void updateRow('tasks', x, { position: n + 1, ...(x === id && status) }) })
  }
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!drag || !over) return
    const id = String(active.id), from = colOf(drag.cols, id), to = colOf(drag.cols, over.id)
    if (!from || !to || from === to) return
    const at = drag.cols[to].indexOf(String(over.id)), rect = active.rect.current.translated
    const below = rect && rect.top > over.rect.top + over.rect.height / 2 ? 1 : 0
    const next = [...drag.cols[to]]
    next.splice(at < 0 ? next.length : at + below, 0, id)
    setDrag({ id, cols: { ...drag.cols, [from]: drag.cols[from].filter((x) => x !== id), [to]: next } })
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = String(active.id), to = drag && colOf(drag.cols, id)
    if (!drag || !over || !to) return setDrag(null)
    const ids = drag.cols[to], at = ids.indexOf(String(over.id))
    const next = at < 0 ? ids : arrayMove(ids, ids.indexOf(id), at)
    if (byId.get(id)?.status !== to || next.join() !== base[to].join()) reorder(id, to, next)
    setDrag({ id, cols: { ...drag.cols, [to]: next }, down: true })
  }

  const add = async (title: string, status: TaskStatus) => {
    const row = await createRow('tasks', { title, notes: '', priority: (priority || 'normal') as Task['priority'], project_id: project && project !== 'none' ? project : null, due_on: null, ...statusPatch(rows, { id: '', status }, status) })
    if (row) { rearrange(); setSearch(''); toast.ok('Task added') }
    return Boolean(row)
  }
  const clearDone = async () => {
    if (await confirm({ title: `Clear ${plural(done.length, 'finished task')}?`, body: filtering ? 'Only the ones that match your filters move to the trash. You can restore them from there.' : 'They move to the trash, where you can restore them.', action: 'Clear done' })) await trashMany('tasks', done.map((t) => t.id), 'task')
  }
  const move = (t: Task, s: TaskStatus) => { if (s === 'done' || t.status === 'done') hold(t.id, t); else leave(t.id); void moveTask(rows, t, s) }
  const remove = (t: Task) => { rearrange(); fadeAway(cardOf(t.id), 'item'); void trashRow('tasks', t.id, t.title) }
  const cardMenu = (t: Task, s: TaskStatus): (MenuItem | false)[] => {
    const ids = base[s], i = ids.indexOf(t.id)
    return [i > 0 && { label: 'Move up', icon: ArrowUp, onSelect: () => { rearrange(); reorder(t.id, s, arrayMove(ids, i, i - 1)) } }, i < ids.length - 1 && { label: 'Move down', icon: ArrowDown, onSelect: () => { rearrange(); reorder(t.id, s, arrayMove(ids, i, i + 1)) } }]
  }
  const clearFilters = () => { rearrange(); setSearch(''); setProject(''); setPriority('') }

  if (error && !rows.length) return <ErrorState message={error} retry={retry} />
  const dragged = drag && !drag.down && byId.get(drag.id)
  return (<>
    <div className="mb-3 grid grid-cols-2 items-center gap-2 md:mb-5 md:flex md:flex-wrap">
      <Filters active={Boolean(project) || Boolean(priority)} search={<SearchInput label="Search tasks" value={search} onChange={(v) => { rearrange(); setSearch(v) }} className="col-span-2 md:w-56" />}>
      <Select aria-label="Filter by collection" value={project} onChange={(e) => { rearrange(); setProject(e.target.value) }} className="md:w-48"><option value="">All collections</option><option value="none">No collection</option>{[...projects.values()].filter((p) => !p.archived_at || rows.some((t) => t.project_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select>
      <Select aria-label="Filter by priority" value={priority} onChange={(e) => { rearrange(); setPriority(e.target.value) }} className="md:w-40"><option value="">Any priority</option>{(['high', 'normal', 'low'] as const).map((p) => <option key={p} value={p}>{PRIORITY[p]}</option>)}</Select>
      </Filters>
      <div className="col-span-2 flex items-center justify-between gap-2 md:ml-auto">
        <Segmented label="View" value={list ? 'list' : 'board'} onChange={(v) => setParams({ tab: 'tasks', ...(v === 'list' && { view: v }) }, { replace: true })} options={[{ value: 'board', label: 'Board', icon: Columns3 }, { value: 'list', label: 'List', icon: List }]} />
        <Button variant="primary" icon={Plus} onClick={() => setEditing({ ...draft(), status: phone && !list ? phoneCol : 'todo' })}>New task</Button>
      </div>
    </div>
    {loading ? <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className={cx('h-96', i > 0 && 'hidden md:block')} />)}</div>
      : filtering && !shown.length ? <EmptyState icon={ListTodo} title="No tasks match" action={<Button onClick={clearFilters}>Clear filters</Button>}>Try a different search, collection or priority.</EmptyState>
      : list ? <div key="list" className="enter"><TaskList tasks={shown} held={held} projects={projects} onEdit={setEditing} onMove={move} onDelete={remove} onNew={() => setEditing(draft())} /></div>
      : <div key="board" className="enter">
        {phone && <Segmented label="Column" value={phoneCol} onChange={setPhoneCol} className="mb-3 [&>button]:flex-1 [&>button]:justify-center" options={STATUSES.map((s) => ({ value: s, label: TASK_STATUS[s], count: s === 'done' ? done.length : base[s].length }))} />}
        <DndContext sensors={sensors} collisionDetection={collide} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} accessibility={{ announcements, screenReaderInstructions: { draggable: 'Press space to pick up this task, arrow keys to move it, space to drop it, or escape to cancel. You can also use its More menu.' } }}
          onDragStart={({ active }) => { spots.current = null; setDrag({ id: String(active.id), cols: base }) }} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
          <div ref={board} className="marking-paper relative grid overflow-hidden rounded-2xl border border-line bg-surface shadow-soft md:grid-cols-3 md:divide-x-2 md:divide-dashed md:divide-line">
            {(phone ? [phoneCol] : STATUSES).map((s) => (
              <Column key={s} status={s} count={s === 'done' ? done.length : cols[s].length} ids={cols[s]} add={<QuickAdd status={s} onAdd={add} />}
                header={s === 'done' && done.length > 0 && <Button size="sm" variant="ghost" className="min-h-10" onClick={() => void clearDone()}>Clear done</Button>}
                footer={s === 'done' && done.length > DONE_LIMIT && <Button size="sm" className="min-h-10" onClick={() => setAll(!all)}>{all ? `Show the latest ${DONE_LIMIT}` : `Show all ${done.length}`}</Button>}>
                {cols[s].map((id) => { const t = byId.get(id); return t && <SortableCard key={id} col={s} task={t} held={held.has(id)} project={projects.get(t.project_id ?? '')} onEdit={setEditing} onMove={move} onDelete={remove} menu={cardMenu(t, s)} /> })}
              </Column>
            ))}
          </div>
          <DragOverlay dropAnimation={dropAnimation()}>{dragged && <Held className={CARD}><CardBody task={dragged} project={projects.get(dragged.project_id ?? '')} onEdit={setEditing} onMove={move} onDelete={remove} handle={<span className={GRIP}><GripVertical className="size-4" aria-hidden /></span>} /></Held>}</DragOverlay>
        </DndContext>
      </div>}
    {editing && <TaskDialog key={'id' in editing ? editing.id : 'new'} task={editing} onClose={() => setEditing(null)} />}
  </>)
}

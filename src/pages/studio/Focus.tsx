import { Plus } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { createRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { daysUntil, plural, today } from '@/lib/format'
import { useGlide, useStagger } from '@/lib/motion'
import type { Task, TaskStatus } from '@/lib/types'
import { Button, Chip, cx, DueChip, Panel, Skeleton } from '@/ui'
import { Struck } from '@/pages/collection/moving'
import { Trouble } from './Trouble'

const SHOWN = 7
const PRIORITY = { high: 0, normal: 1, low: 2 }
/** Late first, then today, then what is under way, then by date; undated work comes last. */
const rank = (t: Task, status: TaskStatus) => { const n = t.due_on ? daysUntil(t.due_on) : null; return n !== null && n < 0 ? 0 : n === 0 ? 1 : status === 'doing' ? 2 : n !== null ? 3 : 4 }

export function Focus() {
  const { rows, loading, error, retry } = useRows('tasks')
  const projects = useProjectMap()
  const glide = useGlide<HTMLUListElement>(), stagger = useStagger(!loading)
  // Finished tasks stay in place, ticked, until she leaves the page: nothing jumps, and a slip is one tap to undo.
  const [ticked, setTicked] = useState<ReadonlyMap<string, TaskStatus>>(new Map())
  const list = useMemo(() => {
    const was = (t: Task) => ticked.get(t.id) ?? t.status
    return rows.filter((t) => t.status !== 'done' || ticked.has(t.id)).sort((a, b) =>
      rank(a, was(a)) - rank(b, was(b)) || (a.due_on ?? '9').localeCompare(b.due_on ?? '9') || PRIORITY[a.priority] - PRIORITY[b.priority] || a.position - b.position)
  }, [rows, ticked])
  const open = list.filter((t) => t.status !== 'done').length
  // Ticking something off should not pull a new row up under her finger, so ticked rows don't use up the limit.
  const shown = list.slice(0, SHOWN + ticked.size)

  const forget = (id: string) => setTicked((m) => { const n = new Map(m); n.delete(id); return n })
  const toggle = async (t: Task) => {
    if (t.status === 'done') {
      const row = await updateRow('tasks', t.id, { status: ticked.get(t.id) ?? 'todo', completed_at: null })
      if (row) forget(t.id)
      return
    }
    setTicked((m) => new Map(m).set(t.id, t.status))
    if (!(await updateRow('tasks', t.id, { status: 'done', completed_at: new Date().toISOString() }))) forget(t.id)
  }
  return (
    <Panel title="Today’s focus" action={open > 0 ? <Link to="/planner?tab=tasks" className="inline-flex min-h-10 items-center text-sm font-semibold text-accent hover:underline">{open > SHOWN ? `See all ${open} tasks` : 'All tasks'}</Link> : undefined}>
      {loading ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11" />)}</div> : error ? <Trouble message={error} retry={retry} /> : (<>
        {shown.length ? <ul ref={glide} className={cx('relative -mx-2', stagger)}>{shown.map((t) => <TaskRow key={t.id} task={t} project={projects.get(t.project_id ?? '')?.title} onToggle={() => void toggle(t)} />)}</ul>
          : <p className="py-3 text-ink-2">{rows.length ? `All clear. You’ve finished ${plural(rows.length, 'task')}.` : 'Nothing on the list. Write down the first thing you want to get done.'}</p>}
        <AddTask />
      </>)}
    </Panel>
  )
}

function TaskRow({ task: t, project, onToggle }: { task: Task; project?: string; onToggle: () => void }) {
  const done = t.status === 'done'
  return (
    <li data-flip={t.id}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 transition-colors duration-200 hover:bg-sunk/60">
        <input type="checkbox" checked={done} onChange={onToggle} className="size-5" />
        <span className="min-w-0 flex-1"><span className={cx('block font-medium break-words transition-colors duration-300', done && 'text-ink-2')}><Struck done={done}>{t.title}</Struck></span>{project && <span className="block truncate text-sm text-ink-2">{project}</span>}</span>
        {!done && t.status === 'doing' && <Chip tone="chalk">Doing</Chip>}
        {!done && t.priority === 'high' && <Chip tone="wine">High</Chip>}
        {!done && <DueChip day={t.due_on} />}
      </label>
    </li>
  )
}

function AddTask() {
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false)
  const add = async (e: FormEvent) => {
    e.preventDefault()
    const typed = title.trim()
    if (!typed || busy) return
    setBusy(true)
    const row = await createRow('tasks', { title: typed, due_on: today(), position: Date.now() / 1000 })
    setBusy(false)
    if (row) setTitle((now) => (now.trim() === typed ? '' : now))
  }
  return (
    <form onSubmit={(e) => void add(e)} className="mt-3 flex gap-2 border-t border-line pt-4">
      <input className="control min-w-0 flex-1" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Add a task for today" placeholder="Add a task for today" />
      <Button type="submit" icon={Plus} busy={busy} disabled={!title.trim()}>Add task</Button>
    </form>
  )
}

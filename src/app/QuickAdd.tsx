import { CalendarPlus, Images, ListTodo, NotebookPen, PencilRuler, Plus, Scissors, Shirt, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { useMatch, useNavigate } from 'react-router-dom'
import { createRow } from '@/lib/db'
import { today } from '@/lib/format'
import { toast } from '@/lib/toast'
import { Button, Dialog, Field, Input, Menu, ProjectSelect } from '@/ui'

export function QuickAdd() {
  const go = useNavigate()
  const here = useMatch('/collections/:id')?.params.id ?? null
  const q = here ? `&project=${here}` : ''
  const [kind, setKind] = useState<'task' | 'date' | null>(null)
  const [title, setTitle] = useState(''), [day, setDay] = useState(''), [project, setProject] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const open = (k: 'task' | 'date') => { setKind(k); setTitle(''); setDay(k === 'date' ? today() : ''); setProject(here) }
  const save = async () => {
    if (!title.trim()) return
    setBusy(true)
    const row = kind === 'task' ? await createRow('tasks', { title: title.trim(), due_on: day || null, project_id: project, position: Date.now() / 1000 }) : await createRow('deadlines', { title: title.trim(), due_on: day || today(), project_id: project, kind: 'deadline' })
    setBusy(false)
    if (row) { toast.ok(kind === 'task' ? 'Task added' : 'Date added', { label: 'View', run: () => go(`/planner?tab=${kind === 'task' ? 'tasks' : 'calendar'}`) }); setKind(null) }
  }
  return (<>
    <Menu label="Add something new" trigger={<span className="flex min-h-10 items-center gap-2 rounded-md bg-wine px-3 font-semibold text-on-wine hover:bg-wine-hover sm:px-4"><Plus className="size-4.5" aria-hidden /><span className="hidden sm:inline">New</span></span>} items={[
      { label: 'Task', icon: ListTodo, onSelect: () => open('task') }, { label: 'Date or deadline', icon: CalendarPlus, onSelect: () => open('date') },
      { label: 'Note', icon: NotebookPen, onSelect: () => go(`/notes?new=1${q}`) }, { label: 'Sketch', icon: PencilRuler, onSelect: () => go(`/sketchbook/new${here ? `?project=${here}` : ''}`) },
      { label: 'Mood board', icon: Images, onSelect: () => go(`/boards?new=1${q}`) }, { label: 'Pattern', icon: Scissors, onSelect: () => go(`/patterns?new=1${q}`) },
      { label: 'Material', icon: ShoppingBag, onSelect: () => go(`/materials?new=1${q}`) }, { label: 'Collection', icon: Shirt, onSelect: () => go('/collections?new=1') },
    ]} />
    <Dialog open={kind !== null} onClose={() => setKind(null)} title={kind === 'task' ? 'New task' : 'New date'} size="sm" onSubmit={() => void save()} footer={<Button type="submit" variant="primary" busy={busy}>{kind === 'task' ? 'Add task' : 'Add date'}</Button>}>
      <div className="space-y-4"><Field label={kind === 'task' ? 'What needs doing?' : 'What is it?'}><Input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'task' ? 'Cut the lining' : 'Final submission'} /></Field><Field label={kind === 'task' ? 'Due' : 'Date'} optional={kind === 'task'}><Input type="date" required={kind === 'date'} value={day} onChange={(e) => setDay(e.target.value)} /></Field><Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field></div>
    </Dialog>
  </>)
}

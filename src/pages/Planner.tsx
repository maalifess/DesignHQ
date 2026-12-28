import { CalendarDays, Clock, ListTodo } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useTitle } from '@/lib/nav'
import { PageHeader, Segmented } from '@/ui'
import { CalendarView } from './planner/CalendarView'
import { TaskBoard } from './planner/TaskBoard'
import { TimeLog } from './planner/TimeLog'

const TABS = [{ value: 'tasks', label: 'Tasks', icon: ListTodo }, { value: 'calendar', label: 'Calendar', icon: CalendarDays }, { value: 'time', label: 'Time', icon: Clock }] as const
type Tab = (typeof TABS)[number]['value']

export default function Planner() {
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab: Tab = TABS.find((t) => t.value === wanted)?.value ?? (params.has('day') ? 'calendar' : 'tasks')
  useTitle('Planner')
  return (<>
    <PageHeader title="Planner" actions={<Segmented<Tab> className="max-sm:[&_svg]:hidden" label="Planner section" value={tab} onChange={(t) => setParams({ tab: t })} options={[...TABS]} />} />
    <div key={tab} className="enter">{tab === 'tasks' ? <TaskBoard /> : tab === 'calendar' ? <CalendarView /> : <TimeLog />}</div>
  </>)
}

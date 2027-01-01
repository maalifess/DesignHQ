import { Square, Timer as TimerIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { duration } from '@/lib/format'
import { toast } from '@/lib/toast'
import { Button, Dialog, Field, IconButton, Input, ProjectSelect } from '@/ui'

/** The running time entry, if any, plus start and stop. */
export function useTimer() {
  const { rows } = useRows('time_entries')
  const running = rows.find((t) => !t.ended_at) ?? null
  // One may have been started elsewhere since this page last looked. A save that fails loads the entries again, so that timer then shows here.
  const start = (project_id: string | null, note = '') => running ? Promise.resolve(null) : createRow('time_entries', { project_id, note, started_at: new Date().toISOString(), ended_at: null }, () => toast.error('A timer is already running on another device'))
  const stop = async () => { if (!running) return; const row = await updateRow('time_entries', running.id, { ended_at: new Date(Math.max(Date.now(), Date.parse(running.started_at))).toISOString() }); if (row) toast.ok(`Logged ${duration(Date.now() - Date.parse(running.started_at))}`) }
  return { running, start, stop }
}
export function useNow(active: boolean, every = 1000) { const [now, setNow] = useState(Date.now); useEffect(() => { if (!active) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t) }, [active, every]); return now }
export const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }

export function TimerButton() {
  const { running, start, stop } = useTimer()
  const projects = useProjectMap()
  const now = useNow(Boolean(running))
  const [open, setOpen] = useState(false), [project, setProject] = useState<string | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  if (running) return <button type="button" onClick={() => void stop()} className="flex min-h-10 items-center gap-2 rounded-md bg-tape px-3 font-semibold text-[#2a1019]" aria-label={`Stop timer, ${clock(now - Date.parse(running.started_at))}`}><Square className="size-3.5 fill-current" aria-hidden /><span className="tabular-nums">{clock(now - Date.parse(running.started_at))}</span><span className="hidden max-w-36 truncate font-medium xl:inline">{projects.get(running.project_id ?? '')?.title ?? (running.note || '')}</span></button>
  return (<>
    <IconButton icon={TimerIcon} label="Start a timer" onClick={() => setOpen(true)} />
    <Dialog open={open} onClose={() => setOpen(false)} title="Start a timer" size="sm" footer={<Button type="submit" variant="primary" busy={busy}>Start timer</Button>} onSubmit={async () => { setBusy(true); const ok = await start(project, note.trim()); setBusy(false); if (ok) { setOpen(false); setNote('') } }}>
      <div className="space-y-4"><Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field><Field label="What are you working on?" optional><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sewing the bodice" /></Field></div>
    </Dialog>
  </>)
}

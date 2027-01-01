import { ChevronLeft, ChevronRight, Clock, Download, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { clock, useNow, useTimer } from '@/app/Timer'
import { useProfile } from '@/lib/auth'
import { csv } from '@/lib/csv'
import { createRow, destroyRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { downloadCsv } from '@/lib/download'
import { duration, formatDay, plural, toDay, today } from '@/lib/format'
import { fadeAway, useCount, useGlide, useStagger } from '@/lib/motion'
import { useNewParam } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { Project, TimeEntry } from '@/lib/types'
import { Button, confirm, cx, Dialog, EmptyState, ErrorState, Field, IconButton, Input, Menu, Panel, ProjectSelect, Skeleton } from '@/ui'
import { Rolling } from '../tools/parts'
import { groupBy, shiftDay, splitByDay, startOfWeek } from './calendar'
import { LIST, projectColour, useSlide } from './shared'
import { ProjectTag } from './TaskBoard'

const pad = (n: number) => String(n).padStart(2, '0')
const toField = (d: Date) => `${toDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const at = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
const span = (ms: number) => (ms > 0 && ms < 60_000 ? 'Under a minute' : duration(ms))
function Total({ ms }: { ms: number }) { const n = useCount(ms); return n === ms ? span(ms) : duration(n) }

function EntryDialog({ entry, project: startProject, onClose, onSaved }: { entry: TimeEntry | null; project: string | null; onClose: () => void; onSaved: (day: string) => void }) {
  const running = Boolean(entry && !entry.ended_at)
  const [first] = useState(() => ({ start: toField(entry ? new Date(entry.started_at) : new Date(Date.now() - 3_600_000)), end: toField(entry?.ended_at ? new Date(entry.ended_at) : new Date()) }))
  const [start, setStart] = useState(first.start), [end, setEnd] = useState(first.end), [project, setProject] = useState(entry?.project_id ?? startProject), [note, setNote] = useState(entry?.note ?? '')
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false)
  // The fields have no seconds, so a time she didn't touch keeps its exact value.
  const from = entry && start === first.start ? Date.parse(entry.started_at) : new Date(start).getTime()
  const to = entry?.ended_at && end === first.end ? Date.parse(entry.ended_at) : new Date(end).getTime()
  const startError = !Number.isFinite(from) ? 'Enter a date and time.' : from > Date.now() ? 'That has not happened yet.' : null
  const endError = running ? null : !Number.isFinite(to) ? 'Enter a date and time.' : to <= from ? 'The end has to be after the start.' : to > Date.now() + 60_000 ? 'That has not happened yet.' : null
  const save = async () => {
    setTried(true)
    if (busy || startError || endError) return
    setBusy(true)
    const values = { project_id: project, note: note.trim(), started_at: new Date(from).toISOString(), ...(!running && { ended_at: new Date(to).toISOString() }) }
    const row = entry ? await updateRow('time_entries', entry.id, values) : await createRow('time_entries', values)
    setBusy(false)
    if (row) { toast.ok(entry ? 'Entry saved' : 'Entry added'); onSaved(toDay(new Date(from))); onClose() }
  }
  return (
    <Dialog open onClose={onClose} title={entry ? 'Edit entry' : 'Add past time'} onSubmit={() => void save()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{entry ? 'Save entry' : 'Add entry'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Started" error={tried ? startError : null}><Input type="datetime-local" max="9999-12-31T23:59" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        {running ? <p className="self-center text-ink-2 sm:pt-6">The timer is still running.</p> : <Field label="Ended" error={tried || (start !== first.start || end !== first.end) ? endError : null} hint={!startError && !endError ? `${span(to - from)}${toDay(new Date(from)) !== toDay(new Date(to)) ? ', shared across midnight' : ''}` : undefined}><Input type="datetime-local" max="9999-12-31T23:59" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>}
        <Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field>
        <Field label="What you worked on" optional><Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Sewing the bodice" /></Field>
      </div>
    </Dialog>
  )
}

function TimerPanel({ projects, onEdit }: { projects: Map<string, Project>; onEdit: (e: TimeEntry) => void }) {
  const { running, start, stop } = useTimer()
  const now = useNow(Boolean(running))
  const [project, setProject] = useState<string | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const spent = running ? now - Date.parse(running.started_at) : 0
  // A length of tape: it is pulled out when the timer starts, and the mark along its edge moves on with each second.
  if (running) return (
    <section aria-label="Running timer" className="relative isolate flex flex-wrap items-center gap-x-6 gap-y-3 overflow-hidden rounded-2xl px-5 pt-4 pb-6 text-[#2a1019] shadow-soft">
      <span aria-hidden className="tape-in absolute inset-0 -z-1 bg-tape"><span className="absolute inset-x-0 bottom-0 h-1.5 bg-[repeating-linear-gradient(90deg,#2a101980_0_1px,transparent_1px_calc(100%/60))]" /><span className="absolute inset-x-0 bottom-0 h-3 bg-[repeating-linear-gradient(90deg,#2a101980_0_1px,transparent_1px_calc(100%/12))]" />
        <span className="absolute inset-0 transition-[translate] duration-300 ease-spring" style={{ translate: `${((Math.floor(spent / 1000) % 60) / 60) * 100}%` }}><span className="absolute bottom-0 h-4 w-0.75 rounded-t-full bg-deep" /></span></span>
      <span role="timer" className="text-4xl font-bold tabular-nums"><span className="sr-only">{clock(spent)}</span><span aria-hidden>{[...clock(spent)].map((c, i, all) => <Rolling key={all.length - i} up>{c}</Rolling>)}</span></span>
      <div className="min-w-0 flex-1 basis-40"><p className="font-semibold break-words">{running.note || 'Studio time'}</p><p className="text-sm break-words">{projects.get(running.project_id ?? '')?.title ?? 'No collection'}, since {at(running.started_at)}</p></div>
      <div className="flex gap-2"><button type="button" onClick={() => onEdit(running)} className="inline-flex min-h-10.5 items-center gap-2 rounded-md px-3 font-semibold transition-[background-color,scale] duration-200 hover:bg-black/10 active:scale-97"><Pencil className="size-4" aria-hidden />Edit</button><Button variant="primary" icon={Square} busy={busy} onClick={async () => { setBusy(true); await stop(); setBusy(false) }}>Stop timer</Button></div>
    </section>
  )
  return (
    <form aria-label="Start a timer" className="enter grid items-end gap-3 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (busy) return; setBusy(true); const row = await start(project, note.trim()); setBusy(false); if (row) setNote('') }}>
      <Field label="What are you working on?"><Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Sewing the bodice" /></Field>
      <Field label="Collection"><ProjectSelect value={project} onChange={setProject} /></Field>
      <Button type="submit" variant="primary" icon={Play} busy={busy}>Start timer</Button>
    </form>
  )
}

export function TimeLog() {
  const { rows, loading, error, retry } = useRows('time_entries')
  const projects = useProjectMap()
  const weekStart = useProfile().profile?.week_starts_on ?? 1
  const active = rows.some((r) => !r.ended_at), now = useNow(active, 30_000)
  const [anchor, setAnchor] = useState(today), [dialog, setDialog] = useState<{ entry: TimeEntry | null; project: string | null } | null>(null)
  useNewParam((project) => setDialog({ entry: null, project }))
  const week = startOfWeek(anchor, weekStart), next = shiftDay(week, 7), last = shiftDay(week, 6), thisWeek = startOfWeek(today(), weekStart)

  const name = useSlide<HTMLSpanElement>(week, 14), sheet = useSlide<HTMLDivElement>(week, 14), glide = useGlide<HTMLDivElement>(), first = useStagger(!loading)

  // An entry that runs past midnight appears under both days, each with its own share of the minutes.
  const parts = useMemo(() => rows.flatMap((entry) => {
    const from = Date.parse(entry.started_at), to = entry.ended_at ? Date.parse(entry.ended_at) : Math.max(now, from)
    const days = splitByDay(from, to)
    return (days.length ? days : [{ day: toDay(new Date(from)), ms: 0 }]).map((p) => ({ ...p, entry, split: days.length > 1 }))
  }), [rows, now])
  const inWeek = parts.filter((p) => p.day >= week && p.day < next)
  const total = inWeek.reduce((n, p) => n + p.ms, 0)
  const days = [...groupBy(inWeek, (p) => p.day)].sort(([a], [b]) => b.localeCompare(a))
  const bars = [...groupBy(inWeek, (p) => (projects.has(p.entry.project_id ?? '') ? p.entry.project_id! : ''))].map(([id, list]) => ({ id, project: projects.get(id), ms: list.reduce((n, p) => n + p.ms, 0) })).filter((b) => b.ms > 0).sort((a, b) => b.ms - a.ms)
  const most = Math.max(1, ...bars.map((b) => b.ms))

  const exportCsv = (list: TimeEntry[], name: string) => {
    const done = list.filter((e) => e.ended_at).sort((a, b) => a.started_at.localeCompare(b.started_at))
    if (!done.length) return toast.info('There are no finished entries to export')
    const stamp = (iso: string) => toField(new Date(iso)).replace('T', ' ')
    downloadCsv(csv([['Started', 'Ended', 'Minutes', 'Hours', 'Collection', 'Note'], ...done.map((e) => { const min = (Date.parse(e.ended_at!) - Date.parse(e.started_at)) / 60_000; return [stamp(e.started_at), stamp(e.ended_at!), Math.round(min), Number((min / 60).toFixed(2)), projects.get(e.project_id ?? '')?.title ?? '', e.note] })]), name)
    toast.ok(`Exported ${plural(done.length, 'entry', 'entries')}`)
  }
  const remove = async (e: TimeEntry) => {
    if (await confirm({ title: 'Delete this entry?', body: `${e.note || 'Studio time'}, ${formatDay(toDay(new Date(e.started_at)), { weekday: true })}. Time entries can't be restored.`, action: 'Delete entry' }) && await destroyRow('time_entries', e.id)) { fadeAway(document.querySelector(`[data-entry="${e.id}"]`), 'item'); toast.ok('Entry deleted') }
  }

  if (error && !rows.length) return <ErrorState message={error} retry={retry} />
  return (
    <div className="space-y-6">
      {loading ? <Skeleton className="h-24" /> : <TimerPanel projects={projects} onEdit={(entry) => setDialog({ entry, project: null })} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto flex w-full items-center gap-1 sm:w-auto">
          <h2 aria-live="polite" className="mr-auto font-display text-2xl font-bold sm:mr-3"><span ref={name} className="inline-block">{week === thisWeek ? 'This week' : `${formatDay(week)} to ${formatDay(last)}`}</span></h2>
          <IconButton icon={ChevronLeft} label="Previous week" onClick={() => setAnchor(shiftDay(week, -7))} />
          {week !== thisWeek && <Button size="sm" className="min-h-10" onClick={() => setAnchor(today())}>This week</Button>}
          <IconButton icon={ChevronRight} label="Next week" disabled={week >= thisWeek} onClick={() => setAnchor(shiftDay(week, 7))} />
        </div>
        <Menu label="Export time" icon={Download} items={[{ label: week === thisWeek ? 'Export this week' : 'Export the week shown', icon: Download, onSelect: () => exportCsv([...new Set(inWeek.map((p) => p.entry))], `studio-time-${week}.csv`) }, { label: 'Export everything', icon: Download, onSelect: () => exportCsv(rows, 'studio-time.csv') }]} />
        <Button icon={Plus} className="max-sm:flex-1" onClick={() => setDialog({ entry: null, project: null })}>Add past time</Button>
      </div>
      {loading ? <Skeleton className="h-64" /> : !inWeek.length ? <EmptyState icon={Clock} title={week === thisWeek ? 'No time logged this week' : 'No time logged that week'}>Start the timer when you sit down to work, or add time you have already spent.</EmptyState>
        : <div ref={glide} className="enter relative grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Panel title="By collection" action={<span className="font-semibold tabular-nums"><Total ms={total} /></span>}>
            <ul className="space-y-4">{bars.map((b, i) => { const hex = projectColour(b.project); return (
              <li key={b.id} data-flip={`bar-${b.id}`}><div className="mb-1 flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-semibold">{b.project?.title ?? 'No collection'}</span><span className="shrink-0 text-sm text-ink-2 tabular-nums"><Total ms={b.ms} /></span></div>
                <div aria-hidden className="h-4 rounded-xs bg-sunk"><div className={cx('tape-in h-full min-w-1 rounded-xs border border-edge transition-[width] duration-700 ease-out', !hex && 'bg-line-strong')} style={{ width: `${(b.ms / most) * 100}%`, animationDelay: `${Math.min(i, 6) * 70}ms`, ...(hex && { background: hex }) }} /></div></li>) })}</ul>
          </Panel>
          <div ref={sheet} className={cx('space-y-5', first)}>{days.map(([day, list]) => <section key={day} aria-label={formatDay(day, { weekday: true })}>
            <div data-flip={day} className="mb-2 flex items-baseline justify-between gap-3 px-1"><h3 className="font-display text-xl font-bold">{day === today() ? 'Today' : formatDay(day, { weekday: true })}</h3><span className="font-semibold tabular-nums">{span(list.reduce((n, p) => n + p.ms, 0))}</span></div>
            <ul className={LIST}>{list.sort((a, b) => b.entry.started_at.localeCompare(a.entry.started_at)).map(({ entry: e, ms, split }) => (
              <li key={e.id} data-entry={e.id} data-flip={`${e.id} ${day}`} className="flex items-center gap-3 py-2 pr-1 pl-4">
                <div className="min-w-0 flex-1"><p className="line-clamp-2 font-semibold break-words">{e.note || 'Studio time'}</p><div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-ink-2"><span className="tabular-nums">{e.ended_at ? `${at(e.started_at)} to ${at(e.ended_at)}` : `Running since ${at(e.started_at)}`}</span>{split && <span>{day === toDay(new Date(e.started_at)) ? 'Runs past midnight' : `Began ${formatDay(toDay(new Date(e.started_at)), { weekday: true })}`}</span>}<ProjectTag project={projects.get(e.project_id ?? '')} /></div></div>
                <span className="shrink-0 font-semibold tabular-nums">{span(ms)}</span>
                <Menu label={`More for ${e.note || 'studio time'}`} items={[{ label: 'Edit', icon: Pencil, onSelect: () => setDialog({ entry: e, project: null }) }, { label: 'Delete', icon: Trash2, danger: true, onSelect: () => void remove(e) }]} />
              </li>))}</ul>
          </section>)}</div>
        </div>}
      {dialog && <EntryDialog key={dialog.entry?.id ?? 'new'} entry={dialog.entry} project={dialog.project} onClose={() => setDialog(null)} onSaved={setAnchor} />}
    </div>
  )
}

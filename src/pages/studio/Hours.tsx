import { useMemo } from 'react'
import { useNow } from '@/app/Timer'
import { useProfile } from '@/lib/auth'
import { useProjectMap, useRows } from '@/lib/db'
import { addDays, duration, fromDay, today } from '@/lib/format'
import { cx, Panel, Skeleton } from '@/ui'
import { Trouble } from './Trouble'

/** Hours this week, one bar a day. Work past midnight counts towards the day it was done. */
export function Hours() {
  const { rows, loading, error, retry } = useRows('time_entries')
  const { profile } = useProfile()
  const projects = useProjectMap()
  const running = rows.some((t) => !t.ended_at)
  const now = useNow(running, 30_000), day = today()
  const { days, total, by } = useMemo(() => {
    const first = profile?.week_starts_on ?? 1, back = (fromDay(day).getDay() - first + 7) % 7
    const start = addDays(day, -back), by = new Map<string, number>()
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i), from = fromDay(d).getTime(), to = fromDay(addDays(d, 1)).getTime()
      let ms = 0
      for (const t of rows) {
        const part = Math.min(to, t.ended_at ? Date.parse(t.ended_at) : now) - Math.max(from, Date.parse(t.started_at))
        if (!(part > 0)) continue
        ms += part
        by.set(t.project_id ?? '', (by.get(t.project_id ?? '') ?? 0) + part)
      }
      return { d, ms }
    })
    return { days, total: days.reduce((n, x) => n + x.ms, 0), by: [...by].sort((a, b) => b[1] - a[1]).slice(0, 3) }
  }, [rows, now, day, profile?.week_starts_on])
  const top = Math.max(...days.map((x) => x.ms), 3_600_000)
  return (
    <Panel title="Hours this week">
      {loading ? <Skeleton className="h-40" /> : error ? <Trouble message={error} retry={retry} /> : (<>
        <p className="text-3xl leading-none font-bold tabular-nums">{duration(total)}</p>
        <p className="mt-1.5 text-sm text-ink-2">{running ? 'Your timer is running and counts here.' : total ? 'Start the timer at the top of the page to add more.' : 'Start the timer at the top of the page when you sit down to work.'}</p>
        <ul className="mt-5 grid grid-cols-7 gap-2">{days.map(({ d, ms }) => {
          const date = fromDay(d), isToday = d === day
          return (
            <li key={d} title={ms ? duration(ms) : undefined} className="text-center">
              <span className="sr-only">{date.toLocaleDateString('en-GB', { weekday: 'long' })}: {ms ? duration(ms) : 'nothing logged'}</span>
              <div aria-hidden className="flex h-24 items-end overflow-hidden rounded-sm bg-sunk"><div className={cx('w-full rounded-t-sm', isToday ? 'bg-wine' : 'bg-chalk')} style={{ height: ms ? `${Math.max(4, (ms / top) * 100)}%` : 0 }} /></div>
              <span aria-hidden className={cx('mt-1.5 block text-sm', isToday ? 'font-bold text-accent' : 'text-ink-2')}>{date.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}</span>
            </li>
          )
        })}</ul>
        {by.length > 0 && <ul className="mt-4 space-y-1.5 border-t border-line pt-3.5 text-sm">{by.map(([id, ms]) => <li key={id} className="flex justify-between gap-3"><span className="truncate">{projects.get(id)?.title ?? 'Other work'}</span><span className="shrink-0 font-semibold tabular-nums">{duration(ms)}</span></li>)}</ul>}
      </>)}
    </Panel>
  )
}

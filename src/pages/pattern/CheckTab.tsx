import { Ruler, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BODY_MEASUREMENTS } from '@/lib/constants'
import { useRows } from '@/lib/db'
import type { Pattern } from '@/lib/types'
import { isMeasured, show, showCm, showDifference } from '@/pages/fit/measure'
import { Button, cx, EmptyState, ErrorState, Field, LinkButton, Segmented, Select, Skeleton } from '@/ui'
import { baseIndex, closestSize, easeFor, matchBody, safeChart, valueAt } from './grade'

/** Who she checked against and any matches she corrected, remembered until the app is closed. */
interface Choice { person: string | null; matches: Record<string, string> }
const remembered = new Map<string, Choice>()

export function CheckTab({ pattern, onAddChart }: { pattern: Pattern; onAddChart: () => void }) {
  const { rows: people, loading, error, retry } = useRows('fit_profiles')
  const chart = useMemo(() => safeChart(pattern.size_chart), [pattern.size_chart])
  const [choice, setChoice] = useState<Choice>(() => remembered.get(pattern.id) ?? { person: null, matches: {} })
  const [picked, setPicked] = useState<string | null>(null)
  const choose = (part: Partial<Choice>) => { const next = { ...choice, ...part }; remembered.set(pattern.id, next); setChoice(next); setPicked(null) }

  if (!chart?.rows.length) return <EmptyState icon={Ruler} title="Add a size chart first" action={<Button variant="primary" onClick={onAddChart}>Go to size chart</Button>}>Once this pattern has measurements by size, you can hold them up against anyone in your fit book.</EmptyState>
  if (loading) return <Skeleton className="h-72" />
  if (error && !people.length) return <ErrorState message={error} retry={retry} />
  if (!people.length) return <EmptyState icon={Users} title="No one to check against yet" action={<LinkButton to="/fit-book?new=1" variant="primary">Add someone to the fit book</LinkButton>}>Measure a person or a dress form, then come back to see which size fits them best.</EmptyState>

  const person = people.find((x) => x.id === choice.person) ?? null
  const matches = chart.rows.map((r) => { const own = choice.matches[r.name]; return own === undefined ? matchBody(r.name) : own || null })
  const best = person ? closestSize(chart, person.measurements, matches) : null
  const size = picked && chart.sizes.includes(picked) ? chart.sizes.indexOf(picked) : best ?? baseIndex(chart)
  const ease = person ? easeFor(chart, size, person.measurements, matches) : []
  const compared = ease.filter((e): e is number => e !== null), tight = compared.filter((e) => e < -0.05).length

  return (
    <div>
      <Field label="Check against" className="mb-5 max-w-sm"><Select value={person?.id ?? ''} onChange={(e) => choose({ person: e.target.value || null })}><option value="">Choose a person or form</option>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
      {!person ? <p className="fade-in text-ink-2">Pick someone from your fit book to see their closest size and how much ease each measurement leaves.</p> : <div key={person.id} className="enter">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-tape-soft px-5 py-4 text-tape-ink">
          {best === null ? <p className="max-w-prose">Nothing on this chart lines up with {person.name}'s measurements yet. Match the rows below, or <Link to={`/fit-book/${person.id}`} className="font-semibold underline">add measurements for {person.name}</Link>.</p>
            : <p className="max-w-prose"><span key={best} className="enter block text-2xl leading-tight font-extrabold">Size {chart.sizes[best]} is closest for {person.name}</span><span className="mt-1 block">{size === best ? '' : `Showing size ${chart.sizes[size]}. `}{tight ? `${tight} of ${compared.length} measurements ${tight === 1 ? 'is' : 'are'} smaller than the body in this size.` : `Every compared measurement clears the body in this size.`}</span></p>}
          {chart.sizes.length > 1 && <Segmented label="Size to compare" value={chart.sizes[size]} onChange={setPicked} options={chart.sizes.map((s) => ({ value: s, label: s }))} />}
        </div>
        <div role="table" aria-label={`Size ${chart.sizes[size]} against ${person.name}`} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
          <div role="row" className={cx(ROW, 'hidden text-sm font-semibold text-ink-2 sm:grid')}><span role="columnheader">On the chart</span><span role="columnheader">Compare with</span><span role="columnheader">Body</span><span role="columnheader">Size {chart.sizes[size]}</span><span role="columnheader">Ease</span></div>
          {chart.rows.map((r, i) => { const id = matches[i], body = id ? person.measurements[id] : undefined, e = ease[i]; const name = r.name || `Row ${i + 1}`; return (
            <div role="row" key={i} className={cx(ROW, 'grid border-t border-line transition-colors duration-200 first:border-0 hover:bg-sunk/40')}>
              <span role="rowheader" className="col-span-3 font-semibold break-words sm:col-span-1">{name}</span>
              <span role="cell" className="col-span-3 sm:col-span-1"><Select aria-label={`Compare ${name} with`} value={id ?? ''} onChange={(ev) => choose({ matches: { ...choice.matches, [r.name]: ev.target.value } })}><option value="">Don't compare</option>{BODY_MEASUREMENTS.map((m) => <option key={m.id} value={m.id}>{m.name}{isMeasured(person.measurements[m.id]) ? '' : ' (not measured)'}</option>)}</Select></span>
              <span role="cell" className="tabular-nums"><Small>Body</Small>{isMeasured(body) ? showCm(body, chart.unit) : <span className="text-ink-2">{id ? 'Not measured' : 'None'}</span>}</span>
              <span role="cell" className="tabular-nums"><Small>Size {chart.sizes[size]}</Small><span key={size} className="enter inline-block">{show(valueAt(r, size, baseIndex(chart)), chart.unit)}</span></span>
              <span role="cell" className={cx('font-bold tabular-nums transition-colors duration-300', e !== null && e !== undefined && (e < -0.05 ? 'text-bad' : 'text-good'))}><Small>Ease</Small>{e === null || e === undefined ? <span className="font-normal text-ink-2">Nothing to compare</span> : <span key={`${size}-${id}`} className="enter inline-block">{showDifference(e, chart.unit).replace('Same', 'None')}{e < -0.05 && <span className="block text-sm font-semibold">Too small</span>}</span>}</span>
            </div>) })}
        </div>
        <p className="mt-3 max-w-prose text-sm text-ink-2">Ease is the chart minus the body. The closest size has the smallest gap across everything compared.</p>
      </div>}
    </div>
  )
}
const ROW = 'grid-cols-3 items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_6rem_6rem_7rem]'
const Small = ({ children }: { children: React.ReactNode }) => <span className="block text-sm font-normal text-ink-2 sm:hidden">{children}</span>

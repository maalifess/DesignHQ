import { ArrowLeftRight, ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { BODY_MEASUREMENTS } from '@/lib/constants'
import { useStagger } from '@/lib/motion'
import type { FitProfile } from '@/lib/types'
import { cx, Field, IconButton, PageHeader, Segmented, Select } from '@/ui'
import { Figure } from './Figure'
import { compare, showCm, showDifference, type Unit } from './measure'

const NAME = new Map<string, string>(BODY_MEASUREMENTS.map((m) => [m.id, m.name])), IDS = BODY_MEASUREMENTS.map((m) => m.id)
export function Compare({ people, a: startA, b: startB, onPick }: { people: FitProfile[]; a: string; b: string; onPick: (a: string, b: string) => void }) {
  const { units } = useProfile()
  // The address follows this state, not the other way round: it updates a beat late, and a quick second choice would undo the first.
  const [[a, b], setPair] = useState([startA, startB])
  useEffect(() => { if (a !== startA || b !== startB) onPick(a, b) }, [a, b]) // eslint-disable-line react-hooks/exhaustive-deps
  const [own, setUnit] = useState<Unit | null>(null), [over, setOver] = useState<string | null>(null)
  const [turned, setTurned] = useState(false), first = useStagger()
  const unit = own ?? units
  const one = people.find((p) => p.id === a), two = people.find((p) => p.id === b)
  const lines = one && two ? compare(one.measurements, two.measurements, IDS) : []
  const biggest = Math.max(0, ...lines.map((l) => Math.abs(l.diff ?? 0)))
  const pick = (label: string, value: string, set: (id: string) => void) => <Field label={label} className="flex-1"><Select value={value} onChange={(e) => set(e.target.value)}><option value="">Choose a profile</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
  return (<>
    <Link to="/fit-book" className="-ml-1.5 inline-flex min-h-10 items-center gap-1 rounded-md px-1.5 text-sm font-semibold text-ink-2 hover:text-ink"><ChevronLeft className="size-4" aria-hidden />Fit book</Link>
    <PageHeader title="Compare two profiles" actions={<Segmented label="Unit" value={unit} onChange={setUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'inches' }]} />} />
    <div className="mb-6 flex max-w-2xl items-end gap-2">{pick('First', one?.id ?? '', (id) => setPair((p) => [id, p[1]]))}<IconButton icon={ArrowLeftRight} label="Swap them" className={cx('[&>svg]:transition-[rotate] [&>svg]:duration-350 [&>svg]:ease-out', turned && '[&>svg]:rotate-180')} onClick={() => { setTurned(!turned); setPair((p) => [p[1], p[0]]) }} />{pick('Second', two?.id ?? '', (id) => setPair((p) => [p[0], id]))}</div>
    {!one || !two ? <p className="text-ink-2">Choose two profiles to see their measurements side by side.</p> : one.id === two.id ? <p className="text-ink-2">That is the same profile twice. Choose another one to compare.</p> : !lines.length ? <p className="text-ink-2">Neither of them has any measurements yet.</p> : (
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="enter overflow-x-auto rounded-2xl border border-line bg-surface shadow-soft"><table className="w-full text-left">
          <thead><tr className="align-bottom text-sm [&>*]:px-2.5 [&>*]:py-2.5 sm:[&>*]:px-4"><th scope="col">Measurement</th><th scope="col" className="break-words">{one.name}</th><th scope="col" className="break-words">{two.name}</th><th scope="col">Difference</th></tr></thead>
          <tbody className={first}>{lines.map((l) => <tr key={l.id} onMouseEnter={() => setOver(l.id)} onMouseLeave={() => setOver(null)} className="border-t border-line tabular-nums transition-colors duration-200 hover:bg-sunk/50 [&>*]:px-2.5 [&>*]:py-2.5 sm:[&>*]:px-4">
            <th scope="row" className="font-semibold">{NAME.get(l.id)}</th><td className="whitespace-nowrap">{l.a === null ? <None /> : showCm(l.a, unit)}</td><td className="whitespace-nowrap">{l.b === null ? <None /> : showCm(l.b, unit)}</td>
            <td>{l.diff === null ? <None /> : <><span className="font-bold whitespace-nowrap">{showDifference(l.diff, unit)}</span><Bar diff={l.diff} max={biggest} /></>}</td></tr>)}</tbody>
        </table></div>
        <div className="hidden rounded-2xl bg-paper lg:sticky lg:top-6 lg:block"><Figure active={over} filled={(id) => lines.some((l) => l.id === id)} label="Where each measurement is taken" className="mx-auto h-[30rem]" /></div>
      </div>)}
    {one && two && one.id !== two.id && lines.length > 0 && <p className="mt-3 text-sm text-ink-2">A plus means {two.name} measures more than {one.name}.</p>}
  </>)
}
const None = () => <span className="text-ink-2"><span aria-hidden>–</span><span className="sr-only">Not measured</span></span>
/** Bars grow left for smaller, right for larger, from a shared centre line. */
const Bar = ({ diff, max }: { diff: number; max: number }) => { const w = max ? (Math.abs(diff) / max) * 50 : 0; return <span aria-hidden className="relative mt-1.5 hidden h-1.5 w-full min-w-24 bg-sunk sm:block"><span key={String(diff < 0)} className={cx('tape-in absolute inset-y-0 transition-[width] duration-500 ease-out', diff < 0 ? 'origin-right! bg-chalk' : 'bg-wine')} style={{ width: `${w}%`, [diff < 0 ? 'right' : 'left']: '50%' }} /><span className="absolute -inset-y-0.5 left-1/2 w-px bg-ink-2" /></span> }

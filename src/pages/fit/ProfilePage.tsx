import { ArrowLeftRight, ChevronLeft, Copy, Ruler, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { BODY_MEASUREMENTS } from '@/lib/constants'
import { trashRow, useRows } from '@/lib/db'
import { removeFiles } from '@/lib/images'
import { useTitle } from '@/lib/nav'
import type { FitProfile } from '@/lib/types'
import { SaveStatus, TitleInput } from '@/pages/pattern/parts'
import { useAutosave } from '@/pages/pattern/useAutosave'
import { cx, EmptyState, ErrorState, Field, ImagePicker, LinkButton, Menu, Segmented, Select, Skeleton, Textarea } from '@/ui'
import { Figure, GUIDE } from './Figure'
import { editableCm, isMeasured, parseMeasure, type Unit } from './measure'
import { duplicateProfile, FIT_KINDS } from './profiles'

const AROUND = ['neck', 'bust', 'underbust', 'waist', 'high_hip', 'hip', 'upper_arm', 'wrist', 'thigh']
const GROUPS = [{ title: 'Around', items: BODY_MEASUREMENTS.filter((m) => AROUND.includes(m.id)) }, { title: 'Lengths and widths', items: BODY_MEASUREMENTS.filter((m) => !AROUND.includes(m.id)) }]
const Back = () => <Link to="/fit-book" className="-ml-1.5 inline-flex min-h-10 items-center gap-1 rounded-md px-1.5 text-sm font-semibold text-ink-2 hover:text-ink"><ChevronLeft className="size-4" aria-hidden />Fit book</Link>

export function ProfilePage({ id }: { id: string }) {
  const { rows, loading, error, retry } = useRows('fit_profiles')
  const row = rows.find((p) => p.id === id)
  const [leaving, setLeaving] = useState(false)
  if (row) return <Editor key={row.id} row={row} other={rows.find((p) => p.id !== id)?.id} setLeaving={setLeaving} />
  if (loading || leaving) return <><Back /><Skeleton className="mt-2 h-11 w-64 max-w-full" /><Skeleton className="mt-6 h-96" /></>
  return <><Back /><div className="mt-4">{error ? <ErrorState message={error} retry={retry} /> : <EmptyState icon={Ruler} title="This profile isn't in the fit book" action={<LinkButton to="/fit-book" variant="primary">See everyone</LinkButton>}>It may have been moved to the trash.</EmptyState>}</div></>
}

function Editor({ row, other, setLeaving }: { row: FitProfile; other?: string; setLeaving: (v: boolean) => void }) {
  const auto = useAutosave('fit_profiles', row, 'name')
  const { view: p, edit, save, settle, flush, state } = auto
  useTitle(p.name || 'Fit profile')
  const { units } = useProfile()
  const navigate = useNavigate()
  const [own, setUnit] = useState<Unit | null>(null), [active, setActive] = useState<string | null>(null), [over, setOver] = useState<string | null>(null)
  const unit = own ?? units, body = p.measurements ?? {}, looking = active ?? over
  const form = useRef<HTMLDivElement>(null)
  const set = (id: string, cm: number | null) => edit((now) => { const { [id]: _old, ...rest } = now.measurements ?? {}; return { measurements: cm === null ? rest : { ...rest, [id]: cm } } })
  const setImage = async (image_path: string | null) => { const old = p.image_path; if (await save({ image_path }) && old) void removeFiles([old]) }
  const duplicate = async () => { if (!(await flush())) return; const copy = await duplicateProfile(auto.current()); if (copy) navigate(`/fit-book/${copy.id}`) }
  const trash = async () => { setLeaving(true); if (await trashRow('fit_profiles', row.id, p.name)) navigate('/fit-book'); else setLeaving(false) }
  const count = BODY_MEASUREMENTS.filter((m) => isMeasured(body[m.id])).length

  return (
    <div onBlur={settle}>
      <Back />
      <header className="enter mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="min-w-0 flex-[1_1_18rem]"><TitleInput label="Name" value={p.name} maxLength={120} onChange={(e) => edit({ name: e.target.value })} /></h1>
        <div className="flex items-center gap-1.5"><SaveStatus state={state} retry={() => void flush()} />
          <Segmented label="Unit" value={unit} onChange={setUnit} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'inches' }]} />
          <Menu label="More for this profile" items={[other !== undefined && { label: 'Compare with someone', icon: ArrowLeftRight, onSelect: () => navigate(`/fit-book?compare=${row.id},${other}`) }, { label: 'Duplicate', icon: Copy, onSelect: () => void duplicate() }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trash() }]} /></div>
      </header>
      <div className="enter grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="sticky top-[calc(var(--stick)+1rem)] self-start lg:top-6">
          <Figure active={looking} onLook={setOver} filled={(id) => isMeasured(body[id])} onPick={(id) => form.current?.querySelector<HTMLInputElement>(`input[data-id="${id}"]`)?.focus()} label={`Front figure showing where each measurement is taken. ${count} of ${BODY_MEASUREMENTS.length} filled in.`} className="mx-auto max-h-[62dvh] w-full" />
          <p className="mt-2 hidden min-h-18 text-center text-sm text-ink-2 sm:block"><span key={looking} className="fade-in block">{looking ? GUIDE[looking]?.how : `${count} of ${BODY_MEASUREMENTS.length} measured. Tap a line to fill it in.`}</span></p>
        </div>
        <div ref={form} className="grid min-w-0 gap-7">
          {GROUPS.map((g) => <section key={g.title} aria-label={g.title}><h2 className="mb-2.5 font-display text-xl font-bold">{g.title}</h2>
            <div className="grid gap-x-5 gap-y-2 sm:gap-y-3 md:grid-cols-2 xl:grid-cols-3">{g.items.map((m) => <MeasureBox key={`${m.id}-${unit}`} id={m.id} name={m.name} unit={unit} cm={body[m.id]} onChange={(cm) => set(m.id, cm)} onActive={setActive} onLook={setOver} active={active === m.id} looked={looking === m.id} />)}</div></section>)}
        </div>
      </div>
      <div className="mt-8 grid gap-5 border-t border-line pt-6 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="grid content-start gap-4"><Field label="Kind" className="max-w-60"><Select value={p.kind} onChange={(e) => edit({ kind: e.target.value as FitProfile['kind'] })}>{FIT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Notes"><Textarea rows={5} value={p.notes} placeholder="Posture, one shoulder lower, how they like things to fit" onChange={(e) => edit({ notes: e.target.value })} /></Field></div>
        <ImagePicker label="Photo" value={p.image_path} onChange={(path) => void setImage(path)} folder="fit" />
      </div>
    </div>
  )
}

/** Keeps exactly what she typed until it is valid and she has moved on, so an odd entry is never thrown away. */
function MeasureBox({ id, name, unit, cm, onChange, onActive, onLook, active, looked }: { id: string; name: string; unit: Unit; cm: number | undefined; onChange: (cm: number | null) => void; onActive: (id: string | null) => void; onLook: (id: string | null) => void; active: boolean; looked: boolean }) {
  const [text, setText] = useState<string | null>(null), [left, setLeft] = useState(false)
  const field = useId()
  const parsed = text === null ? null : parseMeasure(text, unit), problem = left && parsed && !parsed.ok ? parsed.message : null
  return (
    <div onMouseEnter={() => onLook(id)} onMouseLeave={() => onLook(null)} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_6.5rem] max-sm:items-center max-sm:gap-x-2">
      <label htmlFor={field} className={cx('mb-1 block text-sm leading-snug font-semibold transition-colors duration-200 max-sm:mb-0', looked && 'text-accent')}>{name}</label>
      <span className="relative block"><input id={field} data-id={id} type="text" inputMode={unit === 'cm' ? 'decimal' : 'text'} autoComplete="off" value={text ?? (isMeasured(cm) ? editableCm(cm, unit) : '')} aria-invalid={problem ? true : undefined} aria-describedby={`${field}-d`}
        onFocus={(e) => { onActive(id); setLeft(false); e.target.select() }}
        onChange={(e) => { setText(e.target.value); const r = parseMeasure(e.target.value, unit); if (r.ok) onChange(r.cm) }}
        onBlur={() => { onActive(null); setLeft(true); if (!parsed || parsed.ok) setText(null) }}
        className={cx('control pr-9 tabular-nums', problem && 'border-bad!')} /><span aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-ink-2">{unit}</span></span>
      <p id={`${field}-d`} className={problem ? 'col-span-full mt-1 text-sm text-bad' : active ? 'col-span-full mt-1 text-sm text-ink-2 sm:sr-only' : 'sr-only'}>{problem ?? GUIDE[id]?.how}</p>
    </div>
  )
}

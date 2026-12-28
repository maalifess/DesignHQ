import { ArrowLeftRight, Copy, Plus, Ruler, Trash2, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { BODY_MEASUREMENTS } from '@/lib/constants'
import { createRow, trashRow, useRows } from '@/lib/db'
import { ago } from '@/lib/format'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { FitProfile } from '@/lib/types'
import { Button, Dialog, EmptyState, ErrorState, Field, Input, Menu, PageHeader, SearchInput, Select, Skeleton, StudioImage } from '@/ui'
import { GlideList, letLeave } from '@/pages/collection/moving'
import { Compare } from './Compare'
import { isMeasured, showCm } from './measure'
import { duplicateProfile, FIT_KIND, FIT_KINDS } from './profiles'

const KEY = BODY_MEASUREMENTS.filter((m) => ['bust', 'waist', 'hip'].includes(m.id))
export function ProfileList() {
  useTitle('Fit book')
  const { rows, loading, error, retry } = useRows('fit_profiles')
  const { units } = useProfile()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState<string | null>(null), [q, setQ] = useState('')
  useNewParam(() => setAdding(true))
  const comparing = params.has('compare')
  const [a = '', b = ''] = (params.get('compare') ?? '').split(',')
  const shown = useMemo(() => { const w = q.trim().toLowerCase(); return [...rows].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })).filter((p) => !w || p.name.toLowerCase().includes(w) || FIT_KIND[p.kind]?.toLowerCase().includes(w) || p.notes.toLowerCase().includes(w)) }, [rows, q])
  const duplicate = async (p: FitProfile) => { if (busy) return; setBusy(p.id); const copy = await duplicateProfile(p); setBusy(null); if (copy) navigate(`/fit-book/${copy.id}`) }

  if (comparing && !loading && rows.length) return <Compare people={rows} a={a} b={b} onPick={(x, y) => setParams({ compare: `${x},${y}` }, { replace: true })} />
  return (<>
    <PageHeader title="Fit book" description="Measurements for everyone you sew for, and for your dress forms." actions={<>{rows.length > 1 && <Button icon={ArrowLeftRight} onClick={() => setParams({ compare: `${shown[0]?.id ?? ''},${shown[1]?.id ?? ''}` })}>Compare two</Button>}<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add profile</Button></>} />
    {error && !rows.length ? <ErrorState message={error} retry={retry} /> : loading ? <div className="grid gap-px">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      : !rows.length ? <EmptyState icon={Ruler} title="No one measured yet" action={<Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add profile</Button>}>Add a model, a client or your dress form. A drawing shows where to take each measurement.</EmptyState> : <>
        {rows.length > 5 && <SearchInput value={q} onChange={setQ} label="Search profiles" className="mb-4 max-w-sm" />}
        {!shown.length ? <EmptyState icon={Ruler} title="No one by that name" action={<Button onClick={() => setQ('')}>Clear search</Button>} /> :
          <GlideList className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">{shown.map((p) => { const count = BODY_MEASUREMENTS.filter((m) => isMeasured(p.measurements?.[m.id])).length; return (
            <li key={p.id} data-flip={p.id} className="group relative flex items-center gap-1 bg-surface pr-2 transition-[background-color] duration-200 hover:bg-[color-mix(in_srgb,var(--sunk)_40%,var(--surface))]">
              <Link to={`/fit-book/${p.id}`} className="grid min-w-0 flex-1 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 py-3.5 pl-4 focus-visible:-outline-offset-3 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
                {p.image_path ? <StudioImage path={p.image_path} alt="" className="size-14 rounded-full transition-[scale] duration-300 ease-spring group-hover:scale-106" /> : <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-blush text-accent transition-[scale] duration-300 ease-spring group-hover:scale-106">{p.kind === 'dress_form' ? <DressForm className="h-9" /> : <UserRound className="size-6" />}</span>}
                <span className="min-w-0"><span className="block truncate font-display text-xl font-bold">{p.name}</span><span className="block truncate text-sm text-ink-2">{FIT_KIND[p.kind] ?? 'Profile'}, {count ? `${count} of ${BODY_MEASUREMENTS.length} measured` : 'not measured yet'}</span></span>
                <span className="col-span-2 grid grid-cols-3 gap-4 sm:col-span-1 sm:w-80">{KEY.map((m) => <span key={m.id} className="border-l-2 border-tape pl-2.5"><span className="block text-sm text-ink-2">{m.name}</span><span className="block font-bold tabular-nums">{isMeasured(p.measurements?.[m.id]) ? showCm(p.measurements[m.id], units) : <span className="font-normal text-ink-2">Not yet</span>}</span></span>)}</span>
              </Link>
              <Menu label={`More for ${p.name}`} items={[{ label: 'Duplicate', icon: Copy, disabled: busy === p.id, onSelect: () => void duplicate(p) }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => { letLeave(p.id); void trashRow('fit_profiles', p.id, p.name) } }]} />
              <span className="sr-only">Changed {ago(p.updated_at)}</span>
            </li>) })}</GlideList>}
      </>}
    {adding && <NewProfile onClose={() => setAdding(false)} />}
  </>)
}

const DressForm = ({ className }: { className?: string }) => <svg viewBox="0 0 40 60" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" className={className}><path d="M16 5H24L25 11L33 15Q34 23 28 29Q29 34 33 42H7Q11 34 12 29Q6 23 7 15L15 11ZM20 42V55M12 55H28" /></svg>

function NewProfile({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState(''), [kind, setKind] = useState<FitProfile['kind']>('model'), [missing, setMissing] = useState(false), [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!name.trim()) { setMissing(true); return }
    if (busy) return
    setBusy(true)
    const row = await createRow('fit_profiles', { name: name.trim(), kind, measurements: {}, notes: '' })
    setBusy(false)
    if (row) { toast.ok('Profile added'); onClose(); navigate(`/fit-book/${row.id}`) }
  }
  return (
    <Dialog open onClose={onClose} title="Add profile" size="sm" onSubmit={() => void submit()} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Add profile</Button></>}>
      <div className="grid gap-4"><Field label="Name" error={missing && !name.trim() ? 'Give the profile a name' : null}><Input autoFocus value={name} maxLength={120} placeholder="Sana, or Size 10 form" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Who is it?"><Select value={kind} onChange={(e) => setKind(e.target.value as FitProfile['kind'])}>{FIT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field></div>
    </Dialog>
  )
}

import { ArrowLeft, Check, Monitor, Moon, Plus, Sun, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useProfile } from '@/lib/auth'
import { CURRENCIES } from '@/lib/constants'
import { createRow } from '@/lib/db'
import { colourName } from '@/lib/images'
import { measure, money } from '@/lib/format'
import { useTitle } from '@/lib/nav'
import { useTheme, type ThemeChoice } from '@/lib/theme'
import { Button, cx, ErrorState, Field, Input, Segmented, Select, Spinner } from '@/ui'
import { FOCUS, LEVELS, MAKES, MAX_THREADS, readDraft, start, THREADS, TIMES, toProfile, writeDraft, type Answers } from './answers'
import { Mini, Stage } from './Stage'

const ORDER = ['hello', 'name', 'level', 'makes', 'threads', 'measure', 'time', 'focus', 'light', 'collection', 'done'] as const
type Step = (typeof ORDER)[number]
const text: Record<Step, [title: string, note: string]> = {
  hello: ['Hello, come on in', 'This studio is all yours. A few quick questions will make it fit you properly, and every answer sews something onto the piece on the rail.'],
  name: ['What name goes on the label?', 'It’s what your studio will call you.'],
  level: ['Where are you in your fashion life?', 'So the studio talks about the right things.'],
  makes: ['What do you love making?', 'Pick as many as you like. Your favourites come first whenever you choose a garment type.'],
  threads: ['Which threads do you always reach for?', `Choose up to ${MAX_THREADS}. They’ll be waiting whenever you start a collection.`],
  measure: ['How do you like to measure?', 'You can switch at any time. Nothing you’ve saved will change size.'],
  time: ['When do the good ideas turn up?', 'Your studio will know when to cheer you on.'],
  focus: ['What should your studio keep an eye on?', 'Each one is a button on your garment, and a first step on your home page.'],
  light: ['Daylight or lamplight?', 'Try them on. It’s only for this device, and it lives in Settings from now on.'],
  collection: ['What’s on your cutting table?', 'Hang up your first collection now, or leave the rail empty for today.'],
  done: ['All stitched up', 'Your studio is ready for you.'],
}

export default function Welcome({ again }: { again: boolean }) {
  const { userId, fullName } = useAuth()
  const { profile, loading } = useProfile()
  useTitle('Welcome')
  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner label="Threading the needle" /></div>
  if (!profile || !userId) return <div className="mx-auto max-w-lg p-8"><ErrorState message="Your profile could not be opened. Reload the page to try again." /></div>
  return <Questions key={userId} again={again} userId={userId} first={start(profile, fullName)} named={Boolean(profile.display_name || profile.full_name)} />
}

function Questions({ again, userId, first, named }: { again: boolean; userId: string; first: Answers; named: boolean }) {
  const { endWelcome, signOut, fullName } = useAuth()
  const { save, about } = useProfile()
  const navigate = useNavigate()
  const steps = useMemo(() => ORDER.filter((s) => !(again && s === 'collection')), [again])
  const draft = useMemo(() => readDraft(userId, again, first), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [a, setA] = useState<Answers>(draft?.answers ?? first)
  const [at, setAt] = useState(() => Math.min(Math.max(draft?.step ?? 0, 0), steps.length - 2)), [way, setWay] = useState(1), [busy, setBusy] = useState(false)
  const step = steps[at], reached = (s: Step) => at >= steps.indexOf(s) && steps.includes(s)
  const set = (patch: Partial<Answers>) => setA((v) => ({ ...v, ...patch }))
  const panel = useRef<HTMLDivElement>(null), moved = useRef(false)

  useEffect(() => { if (step !== 'done') writeDraft(userId, again, { step: at, answers: a }) }, [again, userId, step, at, a])
  useEffect(() => {
    if (!moved.current) return
    panel.current?.scrollTo(0, 0); window.scrollTo(0, 0)
    // A phone would open its keyboard over the garment, so there only the question itself is focused.
    const field = matchMedia('(hover: hover)').matches ? panel.current?.querySelector<HTMLElement>('[data-first]') : null
    ;(field ?? panel.current?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true })
  }, [at])

  const go = (to: number) => { moved.current = true; setWay(to > at ? 1 : -1); setAt(to) }
  const leave = () => { writeDraft(userId, again, null); endWelcome(); navigate('/', { replace: true }) }
  const finish = async () => {
    setBusy(true)
    const title = a.collection.trim()
    const made = again || !title || await createRow('projects', { id: a.collectionId, title, due_on: a.due || null, palette: a.palette, category: a.level === 'studying' ? 'Assignment' : 'Collection', stage_num: 1 })
    const ok = made && await save(toProfile(a, about))
    setBusy(false)
    if (ok) { writeDraft(userId, again, null); go(at + 1) }
  }
  const skipAll = async () => {
    if (again) return leave()
    setBusy(true)
    const ok = await save({ onboarded_at: new Date().toISOString(), ...(a.name.trim() && (!named || a.name !== first.name || a.fullName !== first.fullName) ? { display_name: a.name.trim(), full_name: a.fullName.trim() || a.name.trim() } : {}) })
    setBusy(false)
    if (ok) leave()
  }
  const last = steps[at + 1] === 'done'
  const answered: Record<Step, boolean> = { hello: true, name: Boolean(a.name.trim()), level: Boolean(a.level), makes: a.makes.length > 0, threads: a.palette.length > 0, measure: true, time: Boolean(a.time) || a.hours > 0, focus: a.focus.length > 0, light: true, collection: Boolean(a.collection.trim()), done: true }
  const next = () => { if (busy) return; if (step === 'done') leave(); else if (last) void finish(); else go(at + 1) }
  const [title, note] = text[step], who = a.name.trim() || fullName?.split(' ')[0] || ''
  return (
    <main className="grid min-h-dvh grid-rows-[max(12rem,31dvh)_1fr] lg:h-dvh lg:grid-cols-[1fr_1.15fr] lg:grid-rows-1 short:grid-cols-[1fr_2fr] short:grid-rows-1">
      <Stage a={a} sewn={{ label: reached('name'), patch: reached('level'), cloth: reached('threads'), tape: reached('measure'), buttons: reached('focus'), tag: reached('collection'), done: step === 'done' }} />
      <form className="flex min-h-0 min-w-0 flex-col" onSubmit={(e) => { e.preventDefault(); next() }}>
        <div className="flex items-center gap-4 px-5 pt-5 sm:px-10 lg:px-14 lg:pt-9 short:px-6 short:pt-3">
          <Progress at={Math.min(at, steps.length - 2)} of={steps.length - 2} />
          {step === 'hello' ? <Button size="sm" variant="ghost" className="-mr-2" onClick={() => void signOut()}>Sign out</Button> : again && step !== 'done' && <Button size="sm" variant="ghost" className="-mr-2" onClick={leave}>Close</Button>}
        </div>
        <div ref={panel} className="flex min-h-0 flex-1 flex-col px-5 py-7 sm:px-10 lg:overflow-y-auto lg:px-14 short:px-6 short:py-4">
          <div key={step} className="step-in my-auto w-full max-w-2xl" style={{ ['--from' as string]: `${way * 40}px` }}>
            <h1 tabIndex={-1} className="font-display text-3xl leading-tight font-bold outline-none sm:text-5xl sm:leading-[1.1] short:text-3xl">{step === 'done' && who ? `${title}, ${who}` : step === 'hello' && who && !again ? `Hello ${who}, come on in` : title}</h1>
            <p className="mt-3 max-w-xl text-base text-ink-2 sm:text-lg short:mt-2 short:text-base">{again && step === 'hello' ? 'Go through the questions again and change whatever no longer fits. What you said last time is already filled in.' : note}</p>
            <div className="mt-7 short:mt-4"><Question step={step} a={a} set={set} again={again} /></div>
          </div>
        </div>
        <div className="glass sticky bottom-0 flex items-center gap-2 border-t border-line/70 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-10 lg:px-14 short:px-6 short:py-2">
          {step === 'hello' ? <Button variant="ghost" busy={busy} onClick={() => void skipAll()}>{again ? 'Not now' : 'Skip the questions'}</Button> : step !== 'done' && <Button variant="ghost" icon={ArrowLeft} disabled={busy} onClick={() => go(at - 1)}>Back</Button>}
          <Button type="submit" variant="primary" busy={busy && step !== 'hello'} className="ml-auto min-w-36">{step === 'hello' ? 'Let’s begin' : step === 'done' ? 'Open the studio' : !answered[step] ? (last ? 'Leave it for later' : 'Skip this one') : last ? 'Finish' : 'Next'}</Button>
        </div>
      </form>
    </main>
  )
}

/** A tape measure, one mark for each question. */
const Progress = ({ at, of }: { at: number; of: number }) => (
  <div className="flex min-h-9 flex-1 items-center gap-3">
    <div role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={of} aria-valuenow={at} className="relative h-4 flex-1 overflow-hidden rounded-xs bg-sunk"><div className="h-full bg-tape transition-[width] duration-700 ease-out" style={{ width: `${(at / of) * 100}%` }} /><div aria-hidden className="absolute inset-0 flex">{Array.from({ length: of }, (_, i) => <span key={i} className="flex-1 border-r border-[#2a1019]/45 last:border-0" style={{ height: '55%' }} />)}</div></div>
    <span className="min-w-12 text-right text-sm font-semibold text-ink-2 tabular-nums">{at ? `${at} of ${of}` : ''}</span>
  </div>
)

function Pick({ on, onClick, children, className, disabled }: { on: boolean; onClick: () => void; children: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={cx('group/pick relative rounded-2xl border-2 text-left shadow-soft transition-[border-color,background-color,translate,scale,box-shadow] duration-250 ease-out active:scale-97 disabled:opacity-45', on ? 'border-wine bg-blush dark:border-accent' : 'border-line bg-surface hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift', className)}>
      {children}{on && <span aria-hidden className="pop-in absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-wine text-on-wine shadow-lift"><Check className="size-3.5" strokeWidth={3.5} /></span>}
    </button>
  )
}
const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

function Question({ step, a, set, again }: { step: Step; a: Answers; set: (p: Partial<Answers>) => void; again: boolean }) {
  const theme = useTheme()
  switch (step) {
    case 'hello': return <ul className="stagger space-y-3 text-base">{['Nine small questions, and you can skip any of them.', 'Your answers stay in your studio. Nobody else sees them.', 'Changed your mind later? They’re all in Settings.'].slice(again ? 1 : 0).map((t) => <li key={t} className="flex items-start gap-3"><span className="mt-0.5 flex size-5.5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good"><Check className="size-3.5" strokeWidth={3} aria-hidden /></span>{t}</li>)}</ul>
    case 'name': return (
      <div className="stagger max-w-md space-y-5">
        <Field label="Your name"><Input data-first value={a.name} maxLength={40} autoComplete="given-name" onChange={(e) => set({ name: e.target.value })} className="min-h-13 text-lg" /></Field>
        <Field label="Full name" optional hint="Only used on your portfolio page, if you ever publish one."><Input value={a.fullName} maxLength={100} autoComplete="name" onChange={(e) => set({ fullName: e.target.value })} /></Field>
      </div>)
    case 'level': return (<>
      <div role="group" aria-label="Where you are" className="stagger grid gap-3 sm:grid-cols-2">{LEVELS.map((l) => <Pick key={l.id} on={a.level === l.id} onClick={() => set({ level: a.level === l.id ? null : l.id })} className="px-5 py-4"><span className="block font-display text-xl font-bold">{l.label}</span><span className="text-ink-2">{l.note}</span></Pick>)}</div>
      <div className="grid transition-[grid-template-rows,opacity] duration-400 ease-out" style={{ gridTemplateRows: a.level === 'studying' || a.level === 'teaching' ? '1fr' : '0fr', opacity: a.level === 'studying' || a.level === 'teaching' ? 1 : 0 }} inert={!(a.level === 'studying' || a.level === 'teaching')}>
        <div className="-mx-1 overflow-hidden px-1"><div className="grid gap-4 pt-6 pb-1 sm:grid-cols-2"><Field label="University or school" optional><Input value={a.university} maxLength={120} onChange={(e) => set({ university: e.target.value })} /></Field><Field label="Programme" optional><Input value={a.program} maxLength={120} placeholder="BA Fashion Design, year 2" onChange={(e) => set({ program: e.target.value })} /></Field></div></div>
      </div>
    </>)
    case 'makes': return <div role="group" aria-label="What you make" className="stagger grid grid-cols-2 gap-3 sm:grid-cols-4">{MAKES.map((m) => <Pick key={m.id} on={a.makes.includes(m.id)} onClick={() => set({ makes: flip(a.makes, m.id) })} className="flex flex-col items-center gap-2 px-2 pt-4 pb-3.5"><Mini cut={m.cut} className={cx('h-20 transition-[color,rotate,scale] duration-300 ease-spring group-hover/pick:-rotate-4', a.makes.includes(m.id) ? 'scale-108 text-accent' : 'text-ink-2')} /><span className="text-center font-semibold">{m.label}</span></Pick>)}</div>
    case 'threads': return <Threads value={a.palette} onChange={(palette) => set({ palette })} />
    case 'measure': return (
      <div className="stagger max-w-xl space-y-6">
        <div role="group" aria-label="Measurements" className="grid grid-cols-2 gap-3">{([['cm', 'Centimetres'], ['in', 'Inches']] as const).map(([u, label]) => <Pick key={u} on={a.units === u} onClick={() => set({ units: u })} className="overflow-visible px-5 pt-4 pb-5"><span className="block font-display text-xl font-bold">{label}</span><span className="text-ink-2">A waist is {measure(70, u)}</span><Ruler every={u === 'cm' ? 10 : 25.4} /></Pick>)}</div>
        <div><p className="mb-2 text-sm font-semibold">Your week starts on</p><Segmented label="Your week starts on" value={String(a.weekStart)} onChange={(v) => set({ weekStart: Number(v) })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }, { value: '6', label: 'Saturday' }]} className="w-fit" /></div>
        <Field label="You pay in" hint={`Fabric at ${money(1250, a.currency)} a metre, for example.`} className="max-w-xs"><Select value={a.currency} onChange={(e) => set({ currency: e.target.value })}>{!CURRENCIES.some(([c]) => c === a.currency) && <option>{a.currency}</option>}{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</Select></Field>
      </div>)
    case 'time': return (
      <div className="space-y-8">
        <div role="group" aria-label="Your best time" className="stagger grid grid-cols-2 gap-3">{TIMES.map((t) => <Pick key={t.id} on={a.time === t.id} onClick={() => set({ time: a.time === t.id ? null : t.id })} className="px-4 py-4 sm:px-5"><span className="block font-display text-xl font-bold">{t.label}</span><span className="text-ink-2">{t.note}</span></Pick>)}</div>
        <div className="max-w-xl"><div className="flex items-baseline justify-between gap-4"><label htmlFor="weekly" className="font-semibold">Hours you’d love to spend making each week</label><output htmlFor="weekly" className="font-display text-2xl font-bold tabular-nums">{a.hours || 'No goal'}</output></div>
          <input id="weekly" type="range" min={0} max={40} step={1} value={a.hours} aria-valuetext={a.hours ? `${a.hours} hours` : 'No goal'} onChange={(e) => set({ hours: Number(e.target.value) })} className="tape-range mt-3" style={{ ['--at' as string]: `${(a.hours / 40) * 100}%` }} />
          <p className="mt-2 text-sm text-ink-2">Slide the button along the tape. Your home page will show how the week is going.</p></div>
      </div>)
    case 'focus': return <div role="group" aria-label="What to keep an eye on" className="stagger grid gap-3 sm:grid-cols-2">{FOCUS.map((f) => <Pick key={f.id} on={a.focus.includes(f.id)} onClick={() => set({ focus: flip(a.focus, f.id) })} className="flex items-center gap-4 px-4 py-3.5"><span className={cx('flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-250', a.focus.includes(f.id) ? 'bg-wine text-on-wine' : 'bg-sunk text-ink-2')}><f.icon className="size-5" aria-hidden /></span><span className="min-w-0"><span className="block font-semibold">{f.label}</span><span className="block text-sm text-ink-2">{f.note}</span></span></Pick>)}</div>
    case 'light': return <div role="group" aria-label="Theme" className="stagger grid gap-3 sm:grid-cols-3">{([['light', 'Daylight', 'Bright and clear', Sun], ['dark', 'Lamplight', 'Soft and cosy', Moon], ['system', 'Follow my device', 'It changes when yours does', Monitor]] as const).map(([id, label, hint, I]) => <Pick key={id} on={theme.choice === id} onClick={() => theme.set(id as ThemeChoice)} className="flex items-center gap-4 p-3.5 sm:flex-col sm:items-stretch sm:gap-0"><Room look={id} /><span className="sm:mt-3 sm:block"><span className="flex items-center gap-2 font-semibold"><I className="size-4 text-accent" aria-hidden />{label}</span><span className="block text-sm text-ink-2">{hint}</span></span></Pick>)}</div>
    case 'collection': return (
      <div className="stagger max-w-md space-y-5">
        <Field label="Collection name" optional><Input data-first value={a.collection} maxLength={160} placeholder="Monsoon wedding guest" onChange={(e) => set({ collection: e.target.value })} className="min-h-13 text-lg" /></Field>
        <Field label="When is it due?" optional><Input type="date" value={a.due} onChange={(e) => set({ due: e.target.value })} /></Field>
        {a.palette.length > 0 && <p className="flex items-center gap-3 text-ink-2"><span className="flex shrink-0 -space-x-1.5">{a.palette.map((c) => <i key={c.hex} className="size-6 rounded-full border-2 border-paper" style={{ background: c.hex }} />)}</span>It starts in your colours. You can change them later.</p>}
      </div>)
    case 'done': return <Summary a={a} again={again} />
  }
}
const Ruler = ({ every }: { every: number }) => <span aria-hidden className="mt-3 block h-3.5 rounded-xs bg-tape" style={{ backgroundImage: `repeating-linear-gradient(90deg, rgb(42 16 25 / 0.65) 0 1.500px, transparent 1.500px ${every * 1.4}px), repeating-linear-gradient(90deg, rgb(42 16 25 / 0.35) 0 1px, transparent 1px ${every * 0.14}px)`, backgroundSize: '100% 9px, 100% 5px', backgroundRepeat: 'no-repeat' }} />
/** A tiny studio, by day or by lamp. */
const Room = ({ look }: { look: 'light' | 'dark' | 'system' }) => {
  const day = 'linear-gradient(#eceff3, #ffffff)', night = 'linear-gradient(#190910, #331823)'
  return <span aria-hidden className="relative block h-18 w-28 shrink-0 overflow-hidden rounded-lg border border-line sm:h-24 sm:w-full" style={{ background: look === 'light' ? day : look === 'dark' ? night : `linear-gradient(115deg, #f3f5f8 50%, #26111a 50%)` }}><i className="absolute inset-y-0 left-0 w-[22%] bg-(image:--velvet)" /><i className="absolute top-[22%] right-0 left-[22%] h-0.75 bg-[#a9adba]" />{['#c05070', '#2f5f8f', '#f5c330'].map((h, i) => <i key={h} className="garment absolute top-[24%] h-[46%] w-[15%]" style={{ left: `${30 + i * 21}%`, background: h }} />)}</span>
}

function Threads({ value, onChange }: { value: Answers['palette']; onChange: (p: Answers['palette']) => void }) {
  const full = value.length >= MAX_THREADS, own = value.filter((c) => !THREADS.some((t) => t.hex === c.hex))
  const [mix, setMix] = useState('#c98b94')
  const has = (hex: string) => value.some((c) => c.hex.toLowerCase() === hex.toLowerCase())
  return (
    <div>
      <div role="group" aria-label="Threads" className="stagger grid grid-cols-6 gap-x-1 gap-y-2 sm:grid-cols-9">
        {[...THREADS, ...own].map((c) => { const on = has(c.hex); return (
          <button key={c.hex} type="button" aria-pressed={on} disabled={!on && full} title={c.name} onClick={() => onChange(on ? value.filter((x) => x.hex !== c.hex) : [...value, c])} className={cx('group/spool flex min-h-16 flex-col items-center justify-end gap-1 rounded-lg pt-1.5 pb-1 transition-[opacity,scale] duration-200 active:scale-92', !on && full && 'opacity-35')}>
            <Spool hex={c.hex} on={on} /><span className={cx('max-w-full truncate text-xs', on ? 'font-bold text-accent' : 'text-ink-2')}>{c.name}</span>
          </button>) })}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2.5 text-sm font-semibold"><input type="color" value={mix} onChange={(e) => setMix(e.target.value)} className="size-10 cursor-pointer rounded-lg border border-line-strong/70 bg-surface p-1" />Dye your own</label>
        <Button size="sm" icon={Plus} disabled={full || has(mix)} onClick={() => onChange([...value, { name: colourName(mix), hex: mix.toLowerCase() }])}>Add this colour</Button>
        <span role="status" className="text-sm text-ink-2">{value.length ? `${value.length} of ${MAX_THREADS} chosen` : ''}</span>
        {value.length > 0 && <Button size="sm" variant="ghost" icon={X} onClick={() => onChange([])}>Start over</Button>}
      </div>
    </div>
  )
}
const Spool = ({ hex, on }: { hex: string; on: boolean }) => (
  <svg viewBox="0 0 40 46" className={cx('h-11 transition-[translate,rotate,scale] duration-350 ease-spring', on ? '-translate-y-1.5 -rotate-6 scale-112' : 'group-hover/spool:-translate-y-1')} aria-hidden>
    <rect x="7" y="2" width="26" height="7" rx="2.5" fill="#d9b88a" stroke="#8a6a45" strokeOpacity="0.6" /><rect x="10" y="9" width="20" height="28" fill={hex} stroke="#2a1019" strokeOpacity="0.28" /><path d="M10 14 30 12M10 19l20-2M10 24l20-2M10 29l20-2M10 34l20-2" stroke="#fff" strokeOpacity="0.32" strokeWidth="1.300" /><path d="M10 9h4v28h-4zM26 9h4v28h-4z" fill="#000" fillOpacity="0.1" /><rect x="7" y="37" width="26" height="7" rx="2.500" fill="#d9b88a" stroke="#8a6a45" strokeOpacity="0.6" />
  </svg>
)

function Summary({ a, again }: { a: Answers; again: boolean }) {
  const lines = [
    a.collection.trim() && !again && `“${a.collection.trim()}” is hanging on your rail.`,
    a.makes.length > 0 && `${list(MAKES.filter((m) => a.makes.includes(m.id)).map((m, i) => (i ? m.label.toLowerCase() : m.label)))} will come first in your garment menus.`,
    a.palette.length > 0 && `${list(a.palette.map((c) => c.name))} ${a.palette.length === 1 ? 'is' : 'are'} ready for your next palette.`,
    `Measurements are in ${a.units === 'cm' ? 'centimetres' : 'inches'}, and prices in ${a.currency}.`,
    a.hours > 0 && `Your home page is counting towards ${a.hours} ${a.hours === 1 ? 'hour' : 'hours'} a week.`,
    a.focus.length > 0 && !again && 'Your first steps are waiting on the home page.',
  ].filter((x): x is string => Boolean(x))
  return <ul className="stagger space-y-3.5 text-base">{lines.map((l) => <li key={l} className="flex items-start gap-3"><span className="mt-0.5 flex size-5.5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good"><Check className="size-3.5" strokeWidth={3} aria-hidden /></span><span>{l}</span></li>)}</ul>
}
const list = (items: string[]) => (items.length < 2 ? items[0] ?? '' : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

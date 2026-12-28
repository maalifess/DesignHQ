// Shared building blocks. Pages compose these; they don't restyle them.
import { ArrowUpDown, ChevronDown, Ellipsis, ImageOff, ImagePlus, LoaderCircle, Search, SlidersHorizontal, TriangleAlert, X } from 'lucide-react'
import {
  createContext, forwardRef, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type ComponentType, type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { create } from 'zustand'
import { STAGES } from '@/lib/constants'
import { dueLabel, urgency } from '@/lib/format'
import { uploadImage, useImageUrl, type Uploaded } from '@/lib/images'
import { useRows } from '@/lib/db'
import { calm, fadeAway, Pill } from '@/lib/motion'
import type { Swatch } from '@/lib/types'

export type Icon = ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ── Buttons ─────────────────────────────────────────────────────────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'btn-wine bg-wine text-on-wine',
  secondary: 'border border-line-strong/70 bg-surface text-ink shadow-[inset_0_1px_0_var(--rim)] hover:border-line-strong hover:bg-sunk/60',
  ghost: 'text-ink hover:bg-sunk',
  danger: 'bg-bad-soft text-bad hover:brightness-95',
}
const BTN = 'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,filter,scale] duration-200 active:scale-97 disabled:opacity-55'
const SIZE = { sm: 'min-h-9 px-3 text-sm touch:min-h-10', md: 'min-h-10.5 px-4 touch:min-h-11' }
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: 'sm' | 'md'; icon?: Icon; busy?: boolean }
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'secondary', size = 'md', icon: I, busy, className, children, type = 'button', disabled, ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || busy} className={cx(BTN, SIZE[size], VARIANT[variant], className)} {...rest}>
      {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : I && <I className="size-4" aria-hidden />}{children}
    </button>
  )
})
export function LinkButton({ to, variant = 'secondary', size = 'md', icon: I, className, children }: { to: string; variant?: Variant; size?: 'sm' | 'md'; icon?: Icon; className?: string; children: ReactNode }) {
  return <Link to={to} className={cx(BTN, SIZE[size], VARIANT[variant], className)}>{I && <I className="size-4" aria-hidden />}{children}</Link>
}
/** Icon-only button. `label` is required: it is the accessible name and the tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: Icon; label: string; active?: boolean; variant?: Variant }>(
  function IconButton({ icon: I, label, active, variant = 'ghost', className, type = 'button', ...rest }, ref) {
    return <button ref={ref} type={type} aria-label={label} title={label} aria-pressed={active} className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-[background-color,color,scale] duration-200 active:scale-90 disabled:opacity-40', active ? 'bg-wine text-on-wine' : VARIANT[variant], variant === 'secondary' && 'touch:size-11', className)} {...rest}><I className="size-4.5" aria-hidden /></button>
  })

// ── Form fields ─────────────────────────────────────────────────────────────
const FieldCtx = createContext<{ id?: string; describedBy?: string; invalid?: boolean }>({})
/** Wraps one control with a visible label, optional hint and error. */
export function Field({ label, hint, error, children, className, optional }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string; optional?: boolean }) {
  const id = useId()
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}{optional && <span className="font-normal text-ink-2"> (optional)</span>}</label>
      <FieldCtx.Provider value={{ id, describedBy: hint || error ? `${id}-d` : undefined, invalid: Boolean(error) }}>{children}</FieldCtx.Provider>
      {(error || hint) && <p id={`${id}-d`} className={cx('mt-1.5 text-sm', error ? 'text-bad' : 'text-ink-2')}>{error || hint}</p>}
    </div>
  )
}
function useField() { const f = useContext(FieldCtx); return { id: f.id, 'aria-describedby': f.describedBy, 'aria-invalid': f.invalid || undefined } }
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) { return <input ref={ref} {...useField()} className={cx('control', className)} {...p} /> })
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 4, ...p }, ref) { return <textarea ref={ref} rows={rows} {...useField()} className={cx('control py-2.5', className)} {...p} /> })
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <span className={cx('relative block min-w-0', className)}><select ref={ref} {...useField()} className="control appearance-none truncate pr-9" {...p}>{children}</select><ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-2" aria-hidden /></span>
})
/** Picks a collection. '' / null means none. */
export function ProjectSelect({ value, onChange, noneLabel = 'No collection', ...rest }: { value: string | null; onChange: (id: string | null) => void; noneLabel?: string; 'aria-label'?: string; className?: string }) {
  const { rows } = useRows('projects')
  return <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest}><option value="">{noneLabel}</option>{rows.filter((p) => !p.archived_at || p.id === value).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select>
}
export function SearchInput({ value, onChange, label, className }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  return <div className={cx('relative min-w-0', className)}><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2" aria-hidden /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="control pl-9" /></div>
}
/** A search box and the choices that narrow it down. On a phone, either way up, the choices fold away behind a button; anywhere bigger everything sits straight in the row or grid around it. */
export function Filters({ search, between, active, children }: { search: ReactNode; /** Stays in view between the two. */ between?: ReactNode; /** Something is chosen, which the button shows while they are folded away. */ active: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(active)
  return (<>
    <div className="col-span-full flex w-full gap-2 max-sm:[&>:first-child]:flex-1 sm:contents short:flex short:[&>:first-child]:max-w-none short:[&>:first-child]:flex-1">{search}<IconButton icon={SlidersHorizontal} label={open ? 'Hide filters' : 'Show filters'} aria-expanded={open} variant="secondary" className={cx('size-11! sm:hidden short:inline-flex', active && 'border-wine! bg-blush! text-accent!')} onClick={() => setOpen(!open)} /></div>
    {between && <div className="col-span-full min-w-0 max-sm:order-1 sm:contents short:order-1 short:block">{between}</div>}
    <div className={cx('col-span-full w-full auto-cols-fr grid-flow-col gap-2 sm:contents', open ? 'enter grid short:grid' : 'hidden short:hidden')}>{children}</div>
  </>)
}
/** A small set of exclusive choices, e.g. filters or views. */
export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: Icon; count?: number }[]; label: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null), drawn = useRef(false)
  // When they don't all fit on a phone the row scrolls, and the chosen one is brought into view.
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: drawn.current && !calm() ? 'smooth' : 'instant' })
    drawn.current = true
  }, [value])
  return (
    <div ref={box} role="group" aria-label={label} className={cx('edges relative isolate flex max-w-full gap-1 overflow-x-auto rounded-lg bg-sunk p-1 shadow-[inset_0_1px_2px_rgb(var(--shade)/0.07)] touch:p-0.5', className)}>
      <Pill on="[aria-pressed=true]" className="-z-1 rounded-md bg-raised shadow-lift" />
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cx('flex min-h-8.5 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition-colors duration-200 max-sm:grow max-sm:justify-center max-sm:gap-1 max-sm:px-2 touch:min-h-10', o.value === value ? 'text-accent' : 'text-ink-2 hover:text-ink')}>{o.icon && <o.icon className="size-4" aria-hidden />}{o.label}{o.count !== undefined && <span className="tabular-nums opacity-70">{o.count}</span>}</button>)}
    </div>
  )
}
export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4"><span><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-ink-2">{hint}</span>}</span>
      <span className="relative mt-0.5 inline-flex shrink-0"><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" /><span className="h-6.5 w-11 rounded-full bg-line-strong transition-colors duration-300 peer-checked:bg-wine peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-chalk" /><span className="absolute top-0.75 left-0.75 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.35)] transition-[translate,scale] duration-300 ease-spring peer-checked:translate-x-4.5 peer-active:scale-90" /></span></label>
  )
}

// ── Dialogs ─────────────────────────────────────────────────────────────────
/** Modal dialog with focus handling and Escape built in. Give it `onSubmit` to make it a form; the footer's submit button then works. */
export const Dialog = ({ open, ...rest }: DialogProps & { open: boolean }) => (open ? <OpenDialog {...rest} /> : null)
interface DialogProps { onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; onSubmit?: (e: FormEvent<HTMLFormElement>) => void }
// A component of its own, because one that goes away as a whole is told while its dialog is still on the page, in time to fade.
function OpenDialog({ onClose, title, children, footer, size = 'md', onSubmit }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const downOnBackdrop = useRef(false)
  useLayoutEffect(() => {
    const d = ref.current, since = performance.now(), opener = document.activeElement
    if (d && !d.open) {
      d.showModal()
      // Forms start in their first field. Not on a phone, where the keyboard would cover half of it.
      if (d.querySelector('form') && matchMedia('(hover: hover)').matches) d.querySelector<HTMLElement>('form input:not([type=checkbox], [type=radio], [type=file], [type=color], [type=hidden], [type=date]), form textarea')?.focus()
    }
    return () => {
      if (!d?.open) return
      if (performance.now() - since > 60) fadeAway(d, 'dialog')
      d.close()
      // The browser gives the focus back, except when two dialogs go at once.
      requestAnimationFrame(() => { if (document.activeElement === document.body && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }) })
    }
  }, [])
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; return () => { if (document.querySelectorAll('dialog[open]').length === 0) document.documentElement.style.overflow = '' } }, [])
  const body = (<>
    <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 sm:px-6 short:pt-3.5 short:pb-1.5"><h2 id={titleId} className="font-display text-2xl leading-tight font-bold break-words">{title}</h2><IconButton icon={X} label="Close" onClick={onClose} className="-mt-1.5 -mr-2" /></header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5 sm:px-6">{children}</div>
    {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5 sm:px-6 short:py-2">{footer}</footer>}
  </>)
  const shell = 'flex max-h-[calc(100dvh-2rem)] flex-col short:max-h-[calc(100dvh-1rem)]'
  return createPortal(
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose() }}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }} onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) onClose() }}
      className={cx('m-auto max-h-none w-[calc(100vw-1.5rem)] rounded-2xl border border-line/70 bg-surface p-0 text-ink shadow-float', { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-6xl' }[size])}>
      {onSubmit ? <form className={shell} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onSubmit(e) }}>{body}</form> : <div className={shell}>{body}</div>}
    </dialog>, document.body)
}
interface Ask { title: string; body?: ReactNode; action: string; danger?: boolean; done: (yes: boolean) => void }
const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }))
/** await confirm({ title, body, action }) → boolean. For permanent actions only; trash has Undo instead. */
export const confirm = (a: Omit<Ask, 'done'>) => new Promise<boolean>((done) => useAsk.setState({ ask: { ...a, done } }))
export function ConfirmHost() {
  const ask = useAsk((s) => s.ask)
  const answer = (yes: boolean) => { ask?.done(yes); useAsk.setState({ ask: null }) }
  return <Dialog open={Boolean(ask)} onClose={() => answer(false)} title={ask?.title ?? ''} size="sm" footer={<><Button onClick={() => answer(false)}>Cancel</Button><Button variant={ask?.danger === false ? 'primary' : 'danger'} onClick={() => answer(true)}>{ask?.action}</Button></>}><div className="text-ink-2">{ask?.body}</div></Dialog>
}

// ── Menu ────────────────────────────────────────────────────────────────────
export interface MenuItem { label: string; icon?: Icon; onSelect: () => void; danger?: boolean; disabled?: boolean }
/** "More" menu. Falsy items are skipped, so conditions can be inlined. */
export function Menu({ label, items, icon = Ellipsis, trigger, className }: { label: string; items: (MenuItem | false | null | undefined)[]; icon?: Icon; trigger?: ReactNode; className?: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null)
  const list = items.filter((i): i is MenuItem => Boolean(i))
  const close = (refocus = true) => { fadeAway(pop.current, 'menu'); setPos(null); if (refocus) btn.current?.focus() }
  useLayoutEffect(() => {
    if (!pos || !pop.current || !btn.current) return
    const p = pop.current, r = btn.current.getBoundingClientRect()
    if (!p.matches(':popover-open')) p.showPopover()
    p.style.left = `${Math.max(8, Math.min(r.right - p.offsetWidth, innerWidth - p.offsetWidth - 8))}px`
    const up = r.bottom + 4 + p.offsetHeight > innerHeight
    p.style.top = `${up ? Math.max(8, r.top - p.offsetHeight - 4) : r.bottom + 4}px`
    p.style.transformOrigin = `${Math.round(r.left + r.width / 2 - parseFloat(p.style.left))}px ${up ? '100%' : '0'}`
    p.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus()
  }, [pos])
  useEffect(() => {
    if (!pos) return
    const opened = performance.now() // a page still gliding from a swipe must not shut the menu she just opened
    const away = (e: Event) => { if (e.type === 'scroll' && performance.now() - opened < 250) return; if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false) }
    document.addEventListener('pointerdown', away, true); document.addEventListener('scroll', away, true)
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('scroll', away, true) }
  }, [pos])
  const open = (e: { preventDefault(): void; stopPropagation(): void }) => { e.preventDefault(); e.stopPropagation(); if (pos) close(); else setPos({ x: 0, y: 0 }) }
  const I = icon
  return (<>
    <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={Boolean(pos)} aria-label={label} title={label} onClick={open} className={cx(!trigger && 'inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-90', className)}>{trigger ?? <I className="size-4.5" aria-hidden />}</button>
    {pos && <div ref={pop} popover="manual" role="menu" aria-label={label} onClick={(e) => e.stopPropagation()} className="fixed inset-auto m-0 max-h-[calc(100dvh-1rem)] min-w-48 overflow-y-auto overscroll-contain rounded-xl border border-line bg-raised p-1 text-ink shadow-float"
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close() }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')]
        all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
      }}>
      {list.map((i) => <button key={i.label} type="button" role="menuitem" disabled={i.disabled} onClick={(e) => { e.preventDefault(); close(); i.onSelect() }} className={cx('flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium transition-colors duration-150 hover:bg-sunk disabled:opacity-45 touch:min-h-11', i.danger && 'text-bad')}>{i.icon && <i.icon className="size-4" aria-hidden />}{i.label}</button>)}
    </div>}
  </>)
}

// ── Page furniture ──────────────────────────────────────────────────────────
/** On a phone the description goes and one action sits beside the title; two share a row of their own below it. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <header className="enter mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6 sm:items-end sm:gap-x-6 sm:gap-y-4 short:mb-4"><div className="min-w-0"><h1 className="font-display text-[1.75rem] leading-tight font-bold break-words sm:text-4xl short:text-3xl">{title}</h1>{description && <p className="mt-1.5 max-w-2xl text-ink-2 max-sm:hidden short:hidden">{description}</p>}</div>{actions && <div className="flex flex-wrap items-center gap-2 max-sm:has-[>:nth-child(2)]:w-full max-sm:has-[>:nth-child(2)]:*:flex-1">{actions}</div>}</header>
}
export function EmptyState({ icon: I, title, children, action }: { icon: Icon; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="sway-host enter flex flex-col items-center rounded-2xl border-2 border-dashed border-line px-6 py-12 text-center"><span className="sway mb-3 flex size-14 items-center justify-center rounded-full bg-blush text-accent" data-sway="12"><I className="size-7" aria-hidden /></span><h3 className="font-display text-xl font-bold">{title}</h3>{children && <p className="mt-1.5 max-w-md text-ink-2">{children}</p>}{action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}</div>
}
export function ErrorState({ message, retry }: { message: string; retry?: () => unknown }) {
  return <div role="alert" className="flex flex-col items-center rounded-xl bg-bad-soft px-6 py-10 text-center"><TriangleAlert className="mb-3 size-7 text-bad" aria-hidden /><p className="max-w-md font-medium">{message}</p>{retry && <Button className="mt-4" onClick={() => void retry()}>Try again</Button>}</div>
}
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx('skeleton rounded-lg', className)} />
export const Spinner = ({ label = 'Loading' }: { label?: string }) => <div role="status" className="flex min-h-40 flex-col items-center justify-center gap-3 text-ink-2 [animation:fade_0.4s_ease-out_0.15s_backwards]"><HangerIcon className="swinging w-11 text-accent" />{label}</div>
/** The standard white panel. */
export const Panel = ({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) => <section className={cx('min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-soft', className)}>{title && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-xl font-bold">{title}</h2>{action}</div>}{children}</section>

type Tone = 'plain' | 'wine' | 'chalk' | 'tape' | 'good' | 'bad'
const TONE: Record<Tone, string> = { plain: 'bg-sunk text-ink-2', wine: 'bg-blush text-accent', chalk: 'bg-chalk-soft text-chalk', tape: 'bg-tape-soft text-tape-ink', good: 'bg-good-soft text-good', bad: 'bg-bad-soft text-bad' }
export const Chip = ({ children, tone = 'plain', className }: { children: ReactNode; tone?: Tone; className?: string }) => <span className={cx('inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[tone], className)}><span className="truncate">{children}</span></span>
/** "In 3 days", coloured by urgency. */
export const DueChip = ({ day, done }: { day: string | null; done?: boolean }) => day ? <Chip tone={done ? 'good' : { late: 'bad', soon: 'tape', later: 'plain', none: 'plain' }[urgency(day)] as Tone}>{done ? 'Done' : dueLabel(day)}</Chip> : null

/** Progress through the nine stages, drawn as a tape measure. Pass onChange to let people set the stage. */
export function TapeMeasure({ stage, onChange, compact }: { stage: number; onChange?: (n: number) => void; compact?: boolean }) {
  if (compact) return (
    <div role="img" aria-label={`Stage ${stage} of 9: ${STAGES[stage - 1]}`} className="relative h-3.5 overflow-hidden rounded-xs bg-sunk"><div className="tape-in h-full bg-tape transition-[width] duration-700 ease-out" style={{ width: `${(stage / 9) * 100}%` }} /><div aria-hidden className="absolute inset-0 grid grid-cols-9">{STAGES.map((s) => <span key={s} className="border-r border-[#2a1019]/45 last:border-0" style={{ height: '55%' }} />)}</div></div>
  )
  return (<>
    <ol className="grid grid-cols-9 overflow-hidden rounded-md border border-line">
      {STAGES.map((name, i) => {
        const n = i + 1, on = n <= stage
        const inner = <><span aria-hidden className="absolute top-0 right-0 h-3 border-r-2 border-[#2a1019]/60" /><span aria-hidden className="absolute top-0 right-1/2 h-1.5 border-r border-[#2a1019]/45" /><span className="block font-display text-lg leading-none font-bold tabular-nums">{n}</span><span className="mt-1 block truncate text-xs font-medium max-sm:sr-only">{name}</span></>
        const cls = cx('relative block h-full w-full px-2.5 pt-4 pb-2.5 text-left max-sm:px-0 max-sm:text-center', 'transition-[background-color,color,filter] duration-300', on ? 'bg-tape text-[#2a1019]' : 'bg-sunk text-ink-2')
        return <li key={name} className="min-w-0">{onChange ? <button type="button" aria-current={n === stage ? 'step' : undefined} title={`Set stage to ${name}`} onClick={() => onChange(n)} style={{ transitionDelay: `${on ? i * 35 : 0}ms` }} className={cx(cls, 'hover:brightness-95 focus-visible:-outline-offset-3')}>{inner}</button> : <span aria-current={n === stage ? 'step' : undefined} className={cls}>{inner}</span>}</li>
      })}
    </ol>
    {/* No room for nine names on a phone, so the one that matters is written underneath. */}
    <p aria-hidden className="mt-1.5 min-h-5.5 text-sm text-ink-2 sm:hidden">{stage > 0 && <span key={stage} className="fade-in"><span className="font-semibold text-ink">{STAGES[stage - 1]}</span>, stage {stage} of 9</span>}</p>
  </>)
}
/** `sway` is how far, in degrees, it swings when the pointer passes. Give the link or card around it `sway-host` to swing from anywhere on it. */
export const HangerIcon = ({ className, sway }: { className?: string; sway?: number }) => <svg data-sway={sway} viewBox="0 0 48 34" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" className={cx(sway ? 'sway' : null, className)} aria-hidden><path d="M19.5 8.5a4.7 4.7 0 1 1 6.6 4.3c-1.3.6-2.1 1.5-2.1 3v1.2M24 17 5.5 27.2c-2.3 1.3-1.4 4.3 1 4.3h35c2.4 0 3.3-3 1-4.3L24 17Z" /></svg>

export function Swatches({ palette, size = 'md', className }: { palette: Swatch[]; size?: 'sm' | 'md'; className?: string }) {
  if (!palette.length) return null
  return <ul className={cx('flex flex-wrap', size === 'sm' ? 'gap-1' : 'gap-1.5', className)}>{palette.map((c, i) => <li key={i} title={`${c.name} ${c.hex}`} className={cx('rounded-xs border border-ink/15', size === 'sm' ? 'size-4' : 'size-7')} style={{ background: c.hex }}><span className="sr-only">{c.name}</span></li>)}</ul>
}

// ── Pictures ────────────────────────────────────────────────────────────────
/** Shows a stored private image. Always give the box a size through className. */
export function StudioImage({ path, alt, className, size = 'thumb', fit = 'cover' }: { path: string | null | undefined; alt: string; className?: string; size?: 'thumb' | 'full'; fit?: 'cover' | 'contain' }) {
  // Links expire after a few hours, so a picture that fails gets one fresh link before we give up.
  const [attempt, setAttempt] = useState(0), [broken, setBroken] = useState<string | null>(null)
  const url = useImageUrl(path, size, attempt)
  if (url === undefined) return <div aria-hidden className={cx('skeleton', className)} />
  if (!url || broken === url) return <div role="img" aria-label={alt || 'No image'} className={cx('flex items-center justify-center bg-sunk text-ink-2/60', className)}><ImageOff className="size-6" aria-hidden /></div>
  return <img src={url} alt={alt} loading="lazy" decoding="async" draggable={false} onError={() => (attempt ? setBroken(url) : setAttempt(1))} className={cx('fade-in', fit === 'cover' ? 'object-cover' : 'object-contain', className)} />
}
/** Choose, drop or paste a picture. Uploads straight away, then calls onChange with the stored path (or null when removed). */
export function ImagePicker({ value, onChange, folder, label = 'Picture', className, onUploaded, onBusy }: { value: string | null; onChange: (path: string | null) => void; folder: string; label?: string; className?: string; onUploaded?: (u: Uploaded) => void; /** True while uploading, so a form can hold off saving. */ onBusy?: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false), [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const take = async (file?: File | null) => { if (!file || busy) return; setBusy(true); onBusy?.(true); const up = await uploadImage(file, folder); setBusy(false); onBusy?.(false); if (up) { onChange(up.path); onUploaded?.(up) } }
  return (
    <div className={className} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]) }} onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void take(f) } }}>
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <input ref={input} type="file" accept="image/*" aria-label={label} tabIndex={-1} className="sr-only" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = '' }} />
      {value && !busy ? <div className="overflow-hidden rounded-lg border border-line"><StudioImage path={value} alt={label} size="full" fit="contain" className="max-h-72 min-h-32 w-full bg-sunk" /><div className="flex gap-1 p-1.5"><Button size="sm" variant="ghost" icon={ArrowUpDown} onClick={() => input.current?.click()}>Replace</Button><Button size="sm" variant="ghost" icon={X} onClick={() => onChange(null)}>Remove</Button></div></div>
        : <button type="button" disabled={busy} onClick={() => input.current?.click()} className={cx('flex min-h-32 w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-6 text-ink-2 transition-colors hover:border-chalk hover:text-ink', over ? 'border-chalk bg-chalk-soft' : 'border-line-strong/70')}>{busy ? <><LoaderCircle className="size-6 animate-spin" aria-hidden />Uploading</> : <><ImagePlus className="size-6" aria-hidden /><span className="font-semibold">Choose a picture</span><span className="text-sm touch:hidden">or drop or paste one here</span></>}</button>}
    </div>
  )
}

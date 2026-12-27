import { TriangleAlert } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { measure, num, toCm } from '@/lib/format'
import { cx, Field, Input } from '@/ui'
import { fraction, parseAmount } from './maths'

export type Units = 'cm' | 'in'
/** Form values that are remembered on this device, so switching calculators never loses them. */
export function useStored<T extends Record<string, unknown>>(name: string, initial: T): [T, (patch: Partial<T>) => void] {
  const key = `atelier-tool:${name}`
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>
      return Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, saved && typeof saved[k] === typeof v ? saved[k] : v])) as T
    } catch { return initial }
  })
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ } }, [key, value])
  return [value, (patch) => setValue((v) => ({ ...v, ...patch }))]
}
/** Typed text to centimetres. NaN when it isn't a number. */
export const length = (text: string, units: Units) => toCm(parseAmount(text), units)
/** For allowances: an empty box means none. */
export const allowance = (text: string, units: Units) => (text.trim() ? length(text, units) : 0)
export const count = (text: string) => parseAmount(text)
/** Lengths of cloth, in the unit a shop uses. */
export const cloth = (cm: number, units: Units) => (units === 'cm' ? `${num(cm / 100, 2)} m` : `${fraction(cm / 91.44, 8)} yd`)
export const show = measure

export function NumberField({ label, value, onChange, units, hint, className }: { label: string; value: string; onChange: (v: string) => void; units?: Units | '%' | string; hint?: string; className?: string }) {
  const odd = value.trim() !== '' && !Number.isFinite(parseAmount(value))
  return <Field label={units ? `${label} (${units})` : label} hint={hint} error={odd ? (units === 'in' ? 'Use a number, such as 25 1/2.' : 'Use a number, such as 25.5.') : null} className={className}><Input inputMode={units === 'in' ? 'text' : 'decimal'} autoComplete="off" maxLength={14} value={value} onChange={(e) => onChange(e.target.value)} /></Field>
}
export const Fields = ({ children, onSubmit }: { children: ReactNode; onSubmit?: () => void }) => <form className="grid grid-cols-2 content-start gap-x-3 gap-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit?.() }}>{children}</form>
export function Calculator({ title, how, fields, children }: { title: string; how: string; fields: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="px-5 pt-5 pb-4 sm:px-6"><h2 className="font-display text-2xl font-bold">{title}</h2><p className="mt-1 max-w-2xl text-ink-2">{how}</p></div>
      <div className="grid border-t border-line xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"><div className="min-w-0 p-5 sm:p-6">{fields}</div><div className="marking-paper min-w-0 border-t border-line bg-paper p-5 sm:p-6 xl:border-t-0 xl:border-l">{children}</div></div>
    </section>
  )
}
export const Problem = ({ children }: { children: ReactNode }) => <p role="status" className="flex items-start gap-2.5 rounded-lg border border-line bg-surface px-4 py-3 font-medium"><TriangleAlert className="mt-0.5 size-4.5 shrink-0 text-bad" aria-hidden />{children}</p>
export const Notice = ({ children, bad }: { children: ReactNode; bad?: boolean }) => <p className={cx('mt-4 rounded-lg px-4 py-3 text-sm font-medium', bad ? 'bg-bad-soft text-bad' : 'bg-tape-soft text-tape-ink')}>{children}</p>
/** The answer first, then the numbers behind it. */
export function Answer({ label, value, rows = [] }: { label: string; value: string; rows?: [label: string, value: string][] }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3.5">
      <p className="text-ink-2">{label}</p><output className="block text-3xl leading-tight font-bold break-words tabular-nums">{value}</output>
      {rows.length > 0 && <dl className="mt-3 border-t border-line pt-1">{rows.map(([l, v]) => <div key={l} className="flex justify-between gap-4 border-b border-line/60 py-1.5 last:border-0"><dt className="text-ink-2">{l}</dt><dd className="text-right font-semibold tabular-nums">{v}</dd></div>)}</dl>}
    </div>
  )
}
/** Lettering inside diagrams, with a paper-coloured edge so lines never cross it. */
export const Label = ({ x, y, size, children, anchor = 'middle' }: { x: number; y: number; size: number; children: ReactNode; anchor?: 'start' | 'middle' | 'end' }) => <text x={x} y={y} fontSize={size} textAnchor={anchor} dominantBaseline="middle" className="fill-ink font-semibold" style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: size * 0.28, strokeLinejoin: 'round' }}>{children}</text>

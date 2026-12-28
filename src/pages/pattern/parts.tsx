// Small pieces shared by the pattern pages and the fit book.
import { Check, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState, type InputHTMLAttributes } from 'react'
import { editable, parseNumber, type Unit } from '@/pages/fit/measure'
import { cx, Input } from '@/ui'
import type { SaveState } from './useAutosave'

export function SaveStatus({ state, retry }: { state: SaveState; retry: () => void }) {
  return (
    <span role="status" className="flex min-h-10 items-center gap-1.5 text-sm text-ink-2 empty:-mr-1.5">
      {state === 'saving' && <><LoaderCircle className="size-3.5 animate-spin" aria-hidden />Saving</>}
      {state === 'saved' && <><Check className="pop-in size-3.5 text-good" strokeWidth={3} aria-hidden />Saved</>}
      {state === 'error' && <><TriangleAlert className="pop-in size-3.5 text-bad" aria-hidden /><span className="text-bad">Not saved</span><button type="button" onClick={retry} className="min-h-10 px-1 font-semibold text-ink underline">Try again</button></>}
    </span>
  )
}

/** Reads like a heading, edits like a field. */
export function TitleInput({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <input aria-label={label} className={cx('-mx-2 w-[calc(100%+1rem)] min-w-0 rounded-md border border-transparent bg-transparent px-2 py-0.5 font-display text-3xl leading-tight font-bold transition-colors hover:border-line-strong/60 focus:border-chalk focus:bg-surface focus:outline-2 focus:outline-offset-0 focus:outline-chalk sm:text-4xl', className)} {...rest} />
}

/** A number box that keeps her exact typing until she leaves it. Only real numbers reach `onChange`; `empty` is what a cleared box means, if anything. */
export function NumberBox({ value, onChange, unit = 'cm', empty, min = -Infinity, max = Infinity, whole, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'> & {
  value: number; onChange: (n: number) => void; unit?: Unit; empty?: number; min?: number; max?: number; whole?: boolean
}) {
  const [text, setText] = useState<string | null>(null)
  const read = (s: string) => { const n = s.trim() ? parseNumber(s) : empty ?? null; return n === null || n < min || n > max ? null : whole ? Math.round(n) : n }
  const bad = text !== null && read(text) === null
  return <Input type="text" inputMode={unit === 'in' ? 'text' : 'decimal'} autoComplete="off" value={text ?? editable(value, unit)} aria-invalid={bad || undefined}
    onChange={(e) => { setText(e.target.value); const n = read(e.target.value); if (n !== null) onChange(n) }} onBlur={() => setText(null)}
    onFocus={(e) => e.target.select()} className={cx('tabular-nums', bad && 'border-bad!', className)} {...rest} />
}


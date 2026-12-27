import { TriangleAlert } from 'lucide-react'
import { money } from '@/lib/format'
import { cx } from '@/ui'

/** Money in hundredths. The bar is a length of tape: solid for spent, striped for still to buy. */
export function Budget({ spent, toBuy, budget, currency }: { spent: number; toBuy: number; budget: number | null; currency: string }) {
  const m = (c: number) => money(c / 100, currency)
  const all = spent + toBuy, over = budget !== null && all > budget
  const full = Math.max(all, budget ?? 0) || 1
  const pct = (n: number) => `${(n / full) * 100}%`
  return (
    <section aria-label="Totals" className="mb-6 rounded-xl border border-line bg-surface p-5">
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <div className="min-w-0"><dt className="flex items-center gap-2 text-sm text-ink-2"><span aria-hidden className="size-3 rounded-xs bg-tape" />Spent</dt><dd className="text-2xl font-bold break-words tabular-nums sm:text-3xl">{m(spent)}</dd></div>
        <div className="min-w-0"><dt className="flex items-center gap-2 text-sm text-ink-2"><span aria-hidden className="size-3 rounded-xs border border-tape bg-tape/35" />Still to buy</dt><dd className="text-2xl font-bold break-words tabular-nums sm:text-3xl">{m(toBuy)}</dd></div>
        {budget !== null && <div className="min-w-0 sm:ml-auto sm:text-right"><dt className="text-sm text-ink-2">{over ? 'Over budget' : 'Left in the budget'}</dt><dd className={cx('flex items-center gap-2 text-2xl font-bold break-words tabular-nums sm:text-3xl sm:justify-end', over && 'text-bad')}>{over && <TriangleAlert className="size-6 shrink-0" aria-hidden />}{m(Math.abs(budget - all))}</dd></div>}
      </dl>
      {budget !== null && <>
        <div aria-hidden className="relative mt-4 h-5 overflow-hidden rounded-xs bg-sunk">
          <div className="absolute inset-y-0 left-0 bg-tape" style={{ width: pct(spent) }} />
          <div className="absolute inset-y-0" style={{ left: pct(spent), width: pct(toBuy), backgroundImage: 'repeating-linear-gradient(135deg, var(--tape) 0 4px, transparent 4px 8px)' }} />
          {over && <div className="absolute inset-y-0 border-l-3 border-bad" style={{ left: pct(budget) }} />}
          <div className="absolute inset-0 grid grid-cols-10">{Array.from({ length: 10 }, (_, i) => <span key={i} className="h-1/2 border-r border-[#2a1019]/40 last:border-0" />)}</div>
        </div>
        <p className="mt-2 text-sm text-ink-2">{over ? `Everything on this list comes to ${m(all)}, which is more than the ${m(budget)} budget.${spent > budget ? '' : ' What you have spent so far is still within it.'}` : `${m(all)} of the ${m(budget)} budget is spent or planned.`}</p>
      </>}
    </section>
  )
}

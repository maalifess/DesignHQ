import { TriangleAlert } from 'lucide-react'
import { money } from '@/lib/format'
import { useTally } from '@/pages/collection/moving'
import { cx } from '@/ui'

/** Money in hundredths. The bar is a length of tape: solid for spent, striped for still to buy. */
export function Budget({ spent, toBuy, budget, currency }: { spent: number; toBuy: number; budget: number | null; currency: string }) {
  const m = (c: number) => money(c / 100, currency)
  const all = spent + toBuy, over = budget !== null && all > budget
  const full = Math.max(all, budget ?? 0) || 1
  const pct = (n: number) => `${(n / full) * 100}%`
  const spentNow = useTally(spent), toBuyNow = useTally(toBuy), restNow = useTally(budget === null ? 0 : Math.abs(budget - all))
  return (
    <section aria-label="Totals" className="enter mb-4 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:mb-6 sm:p-5">
      <dl className="flex flex-wrap gap-x-8 gap-y-3 sm:gap-x-10">
        <div className="min-w-0"><dt className="flex items-center gap-2 text-sm text-ink-2"><span aria-hidden className="size-3 rounded-xs bg-tape" />Spent</dt><dd className="text-2xl font-bold break-words tabular-nums sm:text-3xl">{m(spentNow)}</dd></div>
        <div className="min-w-0"><dt className="flex items-center gap-2 text-sm text-ink-2"><span aria-hidden className="size-3 rounded-xs border border-tape bg-tape/35" />Still to buy</dt><dd className="text-2xl font-bold break-words tabular-nums sm:text-3xl">{m(toBuyNow)}</dd></div>
        {budget !== null && <div className="enter min-w-0 sm:ml-auto sm:text-right"><dt className="text-sm text-ink-2">{over ? 'Over budget' : 'Left in the budget'}</dt><dd className={cx('flex items-center gap-2 text-2xl font-bold break-words tabular-nums sm:text-3xl sm:justify-end transition-colors duration-300', over && 'text-bad')}>{over && <TriangleAlert className="pop-in size-6 shrink-0" aria-hidden />}{m(restNow)}</dd></div>}
      </dl>
      {budget !== null && <>
        <div aria-hidden className="relative mt-4 h-5 overflow-hidden rounded-xs bg-sunk shadow-[inset_0_1px_2px_rgb(var(--shade)/0.12)]">
          <div className="tape-in flex h-full">
            <div className="h-full bg-tape transition-[width] duration-700 ease-out" style={{ width: pct(spent) }} />
            <div className="h-full transition-[width] duration-700 ease-out" style={{ width: pct(toBuy), backgroundImage: 'repeating-linear-gradient(135deg, var(--tape) 0 4px, transparent 4px 8px)' }} />
          </div>
          {over && <div className="fade-in absolute inset-y-0 border-l-3 border-bad transition-[left] duration-700 ease-out" style={{ left: pct(budget) }} />}
          <div className="absolute inset-0 grid grid-cols-10">{Array.from({ length: 10 }, (_, i) => <span key={i} className="h-1/2 border-r border-[#2a1019]/40 last:border-0" />)}</div>
        </div>
        <p key={String(over)} className="fade-in mt-2 text-sm text-ink-2">{over ? `Everything on this list comes to ${m(all)}, which is more than the ${m(budget)} budget.${spent > budget ? '' : ' What you have spent so far is still within it.'}` : `${m(all)} of the ${m(budget)} budget is spent or planned.`}</p>
      </>}
    </section>
  )
}

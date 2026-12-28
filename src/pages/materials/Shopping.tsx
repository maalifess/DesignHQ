import { ArrowLeft, Check, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { MATERIAL_KIND } from '@/lib/constants'
import { updateRow } from '@/lib/db'
import { money, plural } from '@/lib/format'
import { toast } from '@/lib/toast'
import type { Material } from '@/lib/types'
import { Struck } from '@/pages/collection/moving'
import { Button, cx, EmptyState } from '@/ui'
import { lineTotal } from './calc'
import { amount } from './Row'

/** A checklist for use in the shop: big rows, grouped by supplier. Ticked things stay in view so a slip is easy to undo. */
export function Shopping({ rows, currency, scope, onDone }: { rows: Material[]; currency: string; scope: string; onDone: () => void }) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const items = rows.filter((m) => m.status === 'to_buy' || (ticked.has(m.id) && m.status === 'in_hand'))
  const left = items.filter((m) => m.status === 'to_buy')
  const suppliers = [...new Set(items.map((m) => m.supplier.trim()))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b))
  const sum = (list: Material[]) => money(list.reduce((n, m) => n + lineTotal(m), 0) / 100, currency)

  const put = async (m: Material, inHand: boolean) => {
    if (inHand) setTicked((s) => new Set(s).add(m.id))
    const row = await updateRow('materials', m.id, { status: inHand ? 'in_hand' : 'to_buy' })
    if (row && inHand) toast.ok(`${m.name} is in hand`, { label: 'Undo', run: () => void put(m, false) })
  }
  return (
    <div className="enter mx-auto max-w-2xl">
      <button type="button" onClick={onDone} className="group -ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 font-semibold"><ArrowLeft className="size-4.5 transition-[translate] duration-250 ease-out group-hover:-translate-x-0.5" aria-hidden />Materials</button>
      <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Shopping list</h1>
      <p className="mt-1.5 text-ink-2">{scope}. {left.length ? <><strong key={left.length} className="pop-in inline-block font-semibold text-ink tabular-nums">{plural(left.length, 'thing')} left, {sum(left)}</strong></> : <span className="pop-in inline-block">Nothing left to buy.</span>}</p>
      {!items.length ? <div className="mt-6"><EmptyState icon={ShoppingBag} title="Nothing to buy" action={<Button onClick={onDone}>Back to materials</Button>}>Anything marked To buy shows up here.</EmptyState></div>
        : suppliers.map((s) => { const group = items.filter((m) => m.supplier.trim() === s); return (
          <section key={s} className="mt-6"><h2 className="mb-2 flex items-baseline justify-between gap-3 font-display text-xl font-bold"><span className="min-w-0 truncate">{s || 'Any shop'}</span><span className="shrink-0 font-sans text-sm font-semibold text-ink-2 tabular-nums">{sum(group.filter((m) => m.status === 'to_buy'))}</span></h2>
            <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">{group.map((m) => { const done = m.status === 'in_hand'; return (
              <li key={m.id} className="border-b border-line last:border-0"><button type="button" role="checkbox" aria-checked={done} onClick={() => void put(m, !done)} className="group flex min-h-18 w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-200 hover:bg-sunk/50 focus-visible:-outline-offset-3">
                <span aria-hidden className={cx('flex size-8 shrink-0 items-center justify-center rounded-md border-2 transition-[background-color,border-color,scale] duration-300 ease-spring group-active:scale-85', done ? 'border-good bg-good-soft text-good' : 'border-line-strong group-hover:border-good')}>{done && <Check className="pop-in size-5" strokeWidth={3} />}</span>
                <span className="min-w-0 flex-1"><span className={cx('block text-lg leading-snug font-semibold break-words transition-colors duration-300', done && 'text-ink-2')}><Struck done={done}>{m.name}</Struck></span><span className="block text-ink-2">{[amount(m), m.colour, MATERIAL_KIND[m.kind].toLowerCase()].filter(Boolean).join(', ')}</span></span>
                <span className={cx('shrink-0 font-semibold tabular-nums transition-colors duration-300', done && 'text-ink-2')}>{money(lineTotal(m) / 100, currency)}</span></button></li>) })}</ul>
          </section>) })}
      {items.length > 0 && <Button variant="primary" className="mt-6 min-h-12 w-full" onClick={onDone}>Done shopping</Button>}
    </div>
  )
}

import { Copy, ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MATERIAL_KIND, MATERIAL_STATUS } from '@/lib/constants'
import { money, num } from '@/lib/format'
import { Pill } from '@/lib/motion'
import type { Material, MaterialStatus } from '@/lib/types'
import { cx, Menu, StudioImage } from '@/ui'
import { lineTotal, safeUrl } from './calc'

export const amount = (m: Pick<Material, 'quantity' | 'unit'>) => `${num(Number(m.quantity), 3)} ${m.unit}`.trim()
const ON: Record<MaterialStatus, string> = { to_buy: 'text-[#2a1019]', ordered: 'text-chalk', in_hand: 'text-good' }
/** The highlight takes the colour of the box around it, so it changes colour as it slides. */
const FILL: Record<MaterialStatus, string> = { to_buy: 'text-tape', ordered: 'text-chalk-soft', in_hand: 'text-good-soft' }

function StatusPicker({ value, from, name, onChange }: { value: MaterialStatus; from?: MaterialStatus; name: string; onChange: (s: MaterialStatus) => void }) {
  const [lit, setLit] = useState(from ?? value)
  // Two frames on, once the highlight has settled where it starts from.
  useEffect(() => { let f = requestAnimationFrame(() => { f = requestAnimationFrame(() => setLit(value)) }); return () => cancelAnimationFrame(f) }, [value])
  return (
    <div role="group" aria-label={`Status of ${name}`} className={cx('relative isolate flex w-fit gap-0.5 rounded-lg border border-line bg-sunk/60 p-0.5 transition-colors duration-300', FILL[lit])}><Pill on="[data-lit]" className="-z-1 rounded-md bg-current shadow-[0_1px_2px_rgb(var(--shade)/0.18)]" />
      {(Object.keys(MATERIAL_STATUS) as MaterialStatus[]).map((s) => <button key={s} type="button" data-lit={s === lit || undefined} aria-pressed={s === value} onClick={() => { if (s !== value) onChange(s) }} className={cx('min-h-10 rounded-md px-2.5 text-sm font-semibold whitespace-nowrap transition-colors duration-200 focus-visible:-outline-offset-3', s === lit ? ON[s] : 'text-ink-2 hover:text-ink')}>{MATERIAL_STATUS[s]}</button>)}
    </div>
  )
}

export function MaterialRow({ m, from, currency, collection, onEdit, onStatus, onDuplicate, onTrash }: { m: Material; /** The status it has just left, when that moved it to another group. */ from?: MaterialStatus; currency: string; collection?: string; onEdit: () => void; onStatus: (s: MaterialStatus) => void; onDuplicate: () => void; onTrash: () => void }) {
  const link = safeUrl(m.url)
  return (
    <li data-flip={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-3 transition-[background-color] duration-200 first:rounded-t-[15px] last:rounded-b-[15px] last:border-0 hover:bg-[color-mix(in_srgb,var(--sunk)_35%,var(--surface))] sm:px-4 md:grid-cols-[auto_minmax(0,1fr)_auto_8.5rem_auto]">
      {m.image_path ? <StudioImage path={m.image_path} alt="" className="size-12 rounded-md" /> : <span aria-hidden className="flex size-12 items-center justify-center rounded-md bg-sunk text-xs font-semibold text-ink-2">{MATERIAL_KIND[m.kind]}</span>}
      <div className="min-w-0">
        <button type="button" onClick={onEdit} className="tap block max-w-full truncate rounded-sm text-left font-semibold hover:underline">{m.name}</button>
        <p className="line-clamp-2 text-sm break-words text-ink-2 touch:pointer-events-none">{amount(m)} at {money(Number(m.unit_cost), currency)}{m.colour && `, ${m.colour}`}{m.supplier && `, from ${m.supplier}`}{collection && <span className="text-accent">, for {collection}</span>}</p>
        {link && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 max-w-full items-center gap-1 text-sm font-semibold text-chalk underline"><ExternalLink className="size-3.5 shrink-0" aria-hidden /><span className="truncate">{new URL(link).hostname.replace(/^www\./, '')}</span><span className="sr-only"> (opens in a new tab)</span></a>}
      </div>
      <p className="self-start pt-0.5 text-right font-semibold tabular-nums md:order-last md:col-start-4 md:row-start-1 md:self-center md:pt-0">{money(lineTotal(m) / 100, currency)}</p>
      <div className="col-span-2 col-start-1 md:col-span-1 md:col-start-3 md:row-start-1"><StatusPicker value={m.status} from={from} name={m.name} onChange={onStatus} /></div>
      <div className="col-start-3 justify-self-end md:col-start-5 md:row-start-1"><Menu label={`Actions for ${m.name}`} items={[{ label: 'Edit', icon: Pencil, onSelect: onEdit }, { label: 'Duplicate', icon: Copy, onSelect: onDuplicate }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: onTrash }]} /></div>
    </li>
  )
}

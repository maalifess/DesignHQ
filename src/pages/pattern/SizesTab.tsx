import { Download, Plus, Ruler, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { slugify } from '@/lib/format'
import { Pill } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { SizeChart } from '@/lib/types'
import { editable, fraction } from '@/pages/fit/measure'
import { Button, cx, EmptyState, IconButton, Menu, Segmented, Select } from '@/ui'
import { addSize, baseIndex, chartCsv, convertChart, grade, rebase, removeSize, renameSize, safeChart, TEMPLATES, withTemplate, type ChartRow } from './grade'
import { NumberBox } from './parts'
import type { Autosave } from './useAutosave'

export function saveText(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
const cell = (n: number, unit: SizeChart['unit']) => (unit === 'in' ? fraction(n) : editable(n, 'cm'))

export function SizesTab({ auto }: { auto: Autosave<'patterns'> }) {
  const { view: p, edit } = auto
  const { units } = useProfile()
  const chart = useMemo(() => safeChart(p.size_chart), [p.size_chart])
  const change = (fn: (now: SizeChart) => SizeChart) => edit((now) => { const c = safeChart(now.size_chart); return c ? { size_chart: fn(c) } : {} })
  const start = (c: SizeChart) => edit({ size_chart: c })

  if (!chart) return (
    <EmptyState icon={Ruler} title="No size chart yet" action={<>{Object.keys(TEMPLATES).map((t) => <Button key={t} onClick={() => start(withTemplate(null, t, units))}>{t}</Button>)}<Button variant="ghost" onClick={() => start({ unit: units, sizes: ['S', 'M', 'L'], base: 'M', rows: [{ name: '', base: 0, step: 0 }] })}>Blank chart</Button></>}>
      Start from a common block and change the numbers to match yours, or begin with a blank chart.
    </EmptyState>
  )
  const base = baseIndex(chart), table = grade(chart)
  const patchRow = (i: number, part: Partial<ChartRow>) => change((c) => ({ ...c, rows: c.rows.map((r, n) => (n === i ? { ...r, ...part } : r)) }))
  const removeRow = (i: number) => {
    const gone = chart.rows[i], unit = chart.unit
    change((c) => ({ ...c, rows: c.rows.filter((_, n) => n !== i) }))
    toast.ok(`Removed ${gone.name ? `"${gone.name}"` : 'the row'}`, { label: 'Undo', run: () => change((c) => ({ ...c, rows: [...c.rows.slice(0, i), convertChart({ ...c, unit, rows: [gone] }, c.unit).rows[0], ...c.rows.slice(i)] })) })
  }
  const removeChart = () => { const old = chart; edit({ size_chart: null }); toast.ok('Size chart removed', { label: 'Undo', run: () => start(old) }) }
  // The byte order mark makes Excel read accents correctly.
  const exportCsv = () => { saveText(`\ufeff${chartCsv(chart)}`, `${slugify(p.title) || 'pattern'}-size-chart.csv`, 'text/csv;charset=utf-8'); toast.ok('Size chart exported') }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="Chart unit" value={chart.unit} onChange={(u) => change((c) => convertChart(c, u))} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'inches' }]} />
        <label className="flex items-center gap-2 font-semibold"><span aria-hidden>Base size</span><Select aria-label="Base size" value={chart.base} onChange={(e) => change((c) => rebase(c, e.target.value))} className="w-28">{chart.sizes.map((s) => <option key={s}>{s}</option>)}</Select></label>
        <div className="flex items-center gap-1 sm:ml-auto"><Button icon={Download} onClick={exportCsv}>Export CSV</Button><Menu label="More for this chart" items={[...Object.keys(TEMPLATES).map((t) => ({ label: `Add ${t.toLowerCase()} rows`, icon: Plus, onSelect: () => change((c) => withTemplate(c, t, c.unit)) })), { label: 'Remove size chart', icon: Trash2, danger: true, onSelect: removeChart }]} /></div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-soft">
        <div className="relative isolate w-max min-w-full"><Pill on="[data-base]" className="-z-1 h-full! bg-tape-soft" /><table className="w-full border-separate border-spacing-0 text-left">
          <caption className="sr-only">Size chart in {chart.unit === 'cm' ? 'centimetres' : 'inches'}. Base size {chart.base}.</caption>
          <thead><tr className="align-bottom">
            <th scope="col" className="sticky left-0 z-10 min-w-33 border-b border-line bg-surface px-2 py-2.5 text-sm sm:min-w-52 sm:px-3">Measurement</th>
            <th scope="col" className="min-w-22 border-b border-line px-2 py-2.5 text-sm">Step per size</th>
            {chart.sizes.map((s, i) => <th key={`${i}-${s}`} scope="col" data-base={i === base || undefined} className="min-w-24 border-b border-line px-1.5 py-2">
              <SizeName name={s} isBase={i === base} only={chart.sizes.length === 1} rename={(name) => { const ok = renameSize(chart, i, name); if (ok) change((c) => renameSize(c, i, name) ?? c); else if (name.trim() !== s) toast.error(name.trim() ? `There is already a size ${name.trim()}` : 'A size needs a name'); return Boolean(ok) }} remove={() => change((c) => removeSize(c, i))} />
            </th>)}
            <th className="w-12 border-b border-line"><span className="sr-only">Remove row</span></th>
          </tr></thead>
          <tbody>{chart.rows.map((r, i) => { const who = r.name || `row ${i + 1}`; return (
            <tr key={i} className="enter [&>*]:border-b [&>*]:border-line last:[&>*]:border-0">
              <th scope="row" className="sticky left-0 z-10 bg-surface px-2 py-1.5 font-normal sm:px-3"><input aria-label={`Name of row ${i + 1}`} value={r.name} placeholder="Bust" maxLength={80} onChange={(e) => patchRow(i, { name: e.target.value })} className="control font-semibold" /></th>
              <td className="px-2 py-1.5"><NumberBox aria-label={`Step per size for ${who}`} unit={chart.unit} value={r.step} onChange={(step) => patchRow(i, { step })} empty={0} min={-500} max={500} /></td>
              {table[i].map((v, n) => <td key={n} className="fade-in px-1.5 py-1.5 tabular-nums">{n === base ? <NumberBox aria-label={`${who} at base size ${chart.base}`} unit={chart.unit} value={r.base} onChange={(b) => patchRow(i, { base: b })} min={0} max={1000} className="font-semibold" /> : <span className={cx('px-3 whitespace-nowrap', v < 0 && 'text-bad')}>{cell(v, chart.unit)}</span>}</td>)}
              <td className="pr-1.5"><IconButton icon={X} label={`Remove ${who}`} onClick={() => removeRow(i)} /></td>
            </tr>) })}</tbody>
        </table></div>
        {!chart.rows.length && <p className="px-4 py-6 text-ink-2">No measurements yet. Add a row to begin.</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button icon={Plus} onClick={() => change((c) => ({ ...c, rows: [...c.rows, { name: '', base: 0, step: 0 }] }))}>Add row</Button>
        <Button icon={Plus} onClick={() => change((c) => addSize(c, 'start'))}>Smaller size</Button>
        <Button icon={Plus} onClick={() => change((c) => addSize(c, 'end'))}>Larger size</Button>
      </div>
      <p className="mt-3 max-w-prose text-sm text-ink-2">Type the base size's numbers in the yellow column. Every other size adds or takes away the step. Leave a step at 0 for something that stays the same.</p>
    </div>
  )
}

/** Sizes are told apart by name, so a new name is only applied when she leaves the box and it is free. */
function SizeName({ name, isBase, only, rename, remove }: { name: string; isBase: boolean; only: boolean; rename: (s: string) => boolean; remove: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const done = () => { if (text !== null && text.trim() !== name) rename(text); setText(null) }
  return (
    <div>
      {isBase && <span className="enter block px-1.5 text-sm font-semibold text-tape-ink">Base size</span>}
      <div className="flex items-center">
        <input aria-label={`Size name, ${name}`} value={text ?? name} maxLength={16} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(null) }} className="control min-w-0 flex-1 px-2 font-bold" />
        {!only && <button type="button" aria-label={`Remove size ${name}`} title={`Remove size ${name}`} onClick={remove} className="inline-flex h-10 w-7 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors duration-200 hover:bg-sunk hover:text-ink"><X className="size-3.5" aria-hidden /></button>}
      </div>
    </div>
  )
}

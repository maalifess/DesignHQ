import { Plus, X } from 'lucide-react'
import { useProfile } from '@/lib/auth'
import { useRows } from '@/lib/db'
import { duration, money, num } from '@/lib/format'
import { fadeAway, Pill, useGlide } from '@/lib/motion'
import { Button, cx, Field, IconButton, Input, ProjectSelect, Select } from '@/ui'
import { totals } from '../materials/calc'
import { convertLength, fabricLay, fraction, garmentPrice, GSM_PER_OZ, parseAmount, shopLength, type LayPiece, type LengthUnit } from './maths'
import { allowance, Answer, Calculator, cloth, count, Fields, Label, length, Notice, NumberField, Problem, Rolling, show, useDrawing, useStored, type Units } from './parts'

// ── Fabric needed ───────────────────────────────────────────────────────────
interface PieceForm { id: number; name: string; w: string; h: string; quantity: string; rotate: boolean }
const COLOURS = ['fill-blush stroke-accent', 'fill-chalk-soft stroke-chalk', 'fill-tape-soft stroke-tape-ink', 'fill-good-soft stroke-good']
export function FabricNeeded({ units }: { units: Units }) {
  const cm = units === 'cm'
  const [f, set] = useStored(`lay-${units}`, { width: cm ? '140' : '54', shrink: '3', pieces: [
    { id: 1, name: 'Front', w: cm ? '55' : '22', h: cm ? '70' : '28', quantity: '1', rotate: false }, { id: 2, name: 'Back', w: cm ? '30' : '12', h: cm ? '70' : '28', quantity: '2', rotate: false }, { id: 3, name: 'Sleeve', w: cm ? '45' : '18', h: cm ? '60' : '24', quantity: '2', rotate: false },
  ] as PieceForm[] })
  const list = f.pieces.filter((p) => p && typeof p.w === 'string' && typeof p.h === 'string' && typeof p.quantity === 'string')
  const pieces: LayPiece[] = list.map((p, i) => ({ name: p.name || `Piece ${i + 1}`, w: length(p.w, units), h: length(p.h, units), quantity: count(p.quantity), rotate: p.rotate }))
  const width = length(f.width, units)
  const r = fabricLay(pieces, width, f.shrink.trim() ? parseAmount(f.shrink) : 0)
  const change = (id: number, patch: Partial<PieceForm>) => set({ pieces: list.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
  const lay = r.ok ? r.value : null, drawing = useDrawing(r.ok), glide = useGlide<HTMLDivElement>()
  // Named by piece and copy, so a piece slides to its new place in the lay when the numbers change.
  const copies: Record<number, number> = {}, keys = lay?.placed.map((p) => `${p.piece} ${(copies[p.piece] = (copies[p.piece] ?? 0) + 1)}`) ?? []
  return (
    <Calculator title="Fabric needed" how="Each piece is treated as a rectangle and laid in rows across the fabric, tallest first. The length is then divided by what is left after shrinkage. It is an estimate: a careful lay by hand can often use less."
      fields={<div ref={glide} className="relative space-y-5">
        <Fields><NumberField label="Fabric width" units={units} value={f.width} onChange={(v) => set({ width: v })} /><NumberField label="Shrinkage" units="%" value={f.shrink} onChange={(shrink) => set({ shrink })} /></Fields>
        <ol className="space-y-3">{list.map((p, i) => (
          <li key={p.id} data-flip={p.id} className="rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center gap-2"><span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sunk text-sm font-bold">{i + 1}</span><Input aria-label={`Name of piece ${i + 1}`} value={p.name} maxLength={60} placeholder={`Piece ${i + 1}`} onChange={(e) => change(p.id, { name: e.target.value })} /><IconButton icon={X} label={`Remove ${p.name || `piece ${i + 1}`}`} onClick={(e) => { fadeAway(e.currentTarget.closest('li'), 'item'); set({ pieces: list.filter((x) => x.id !== p.id) }) }} /></div>
            <div className="mt-3 grid grid-cols-3 gap-2"><NumberField label="Width" units={units} value={p.w} onChange={(w) => change(p.id, { w })} /><NumberField label="Length" units={units} value={p.h} onChange={(h) => change(p.id, { h })} /><NumberField label="Cut" value={p.quantity} onChange={(quantity) => change(p.id, { quantity })} /></div>
            <label className="mt-1.5 flex min-h-10 items-center gap-2.5 text-sm font-medium"><input type="checkbox" checked={p.rotate} onChange={(e) => change(p.id, { rotate: e.target.checked })} />Can be turned sideways, off the grain</label>
          </li>))}</ol>
        <div data-flip="add" className="w-fit"><Button icon={Plus} disabled={list.length >= 40} onClick={() => set({ pieces: [...list, { id: Math.max(0, ...list.map((p) => p.id)) + 1, name: '', w: '', h: '', quantity: '1', rotate: false }] })}>Add piece</Button></div>
      </div>}>
      {!lay ? <Problem>{!r.ok && r.error}</Problem> : <>
        {lay.placed.length > 0 && <Answer label="Buy about" value={cloth(shopLength(lay.buy, units), units)} rows={[['Length of the lay', show(lay.length, units)], ['With shrinkage', show(lay.buy, units)], ['Fabric used by pieces', `${Math.round(lay.used * 100)}%`]]} />}
        {lay.tooWide.length > 0 && <Notice bad>{lay.tooWide.map((i) => pieces[i].name).join(', ')} {lay.tooWide.length === 1 ? 'is' : 'are'} wider than the fabric, so {lay.tooWide.length === 1 ? 'it is' : 'they are'} left out. Use wider cloth, {lay.tooWide.some((i) => !pieces[i].rotate && pieces[i].h <= width) ? 'let the piece turn sideways, ' : ''}or add a seam.</Notice>}
        {lay.placed.length > 0 && <figure className="mt-5"><div className="max-h-[34rem] overflow-y-auto rounded-xl border border-line bg-surface p-3 shadow-soft"><svg viewBox={`0 0 ${width} ${lay.length}`} role="img" aria-label={`Lay of ${lay.placed.length} pieces on fabric ${show(width, units)} wide and ${show(lay.length, units)} long`} className="mx-auto block w-full max-w-md">
          <rect width={width} height={lay.length} className="fill-sunk" />
          {lay.placed.map((p, i) => <g key={keys[i]} className={cx('origin-center transition-[translate] duration-500 ease-out [transform-box:fill-box]', drawing && 'pop-in')} style={{ translate: `${p.x}px ${p.y}px`, animationDelay: `${Math.min(i, 12) * 50}ms` }}><rect width={p.w} height={p.h} strokeWidth={1.3} vectorEffect="non-scaling-stroke" className={COLOURS[p.piece % COLOURS.length]} /><Label x={p.w / 2} y={p.h / 2} size={Math.min(width * 0.055, p.w * 0.6, p.h * 0.6)}>{p.piece + 1}</Label></g>)}
        </svg></div><figcaption className="mt-2 text-sm text-ink-2">The fabric’s width runs across, its length runs down. Numbers match your list.</figcaption></figure>}
      </>}
    </Calculator>
  )
}

// ── Garment price ───────────────────────────────────────────────────────────
export function GarmentPrice() {
  const { currency } = useProfile()
  const { rows: materials } = useRows('materials')
  const { rows: times } = useRows('time_entries')
  const [f, set] = useStored('price', { project: '', materials: '3000', hours: '10', rate: '500', garments: '1', overheads: '10', profit: '25', retail: '2' })
  const spend = f.project ? totals(materials.filter((m) => m.project_id === f.project)).all / 100 : 0
  const ms = f.project ? times.filter((t) => t.project_id === f.project && t.ended_at).reduce((n, t) => n + Math.max(0, Date.parse(t.ended_at!) - Date.parse(t.started_at)), 0) : 0
  const r = garmentPrice({ materials: allowance(f.materials, 'cm'), hours: allowance(f.hours, 'cm'), rate: allowance(f.rate, 'cm'), overheads: allowance(f.overheads, 'cm'), profit: allowance(f.profit, 'cm'), retailTimes: parseAmount(f.retail), garments: count(f.garments) })
  const m = (cents: number) => money(cents / 100, currency)
  return (
    <Calculator title="Garment price" how="Materials and your time, plus overheads, make the cost. Profit on top gives the wholesale price, and shops usually sell at about twice that."
      fields={<Fields>
        <div className="col-span-2 rounded-xl bg-sunk p-3"><Field label="Start from a collection" optional><ProjectSelect value={f.project || null} onChange={(id) => set({ project: id ?? '' })} /></Field>
          {f.project && <div className="enter mt-2.5 flex flex-wrap items-center justify-between gap-2"><p className="text-sm">{money(spend, currency)} of materials and {duration(ms)} logged</p><Button size="sm" className="min-h-10" disabled={!spend && !ms} onClick={() => set({ materials: num(spend), hours: num(ms / 3_600_000) })}>Use these</Button></div>}</div>
        <NumberField label="Materials" units={currency} value={f.materials} onChange={(v) => set({ materials: v })} /><NumberField label="Garments these cover" value={f.garments} onChange={(garments) => set({ garments })} />
        <NumberField label="Hours of work" value={f.hours} onChange={(hours) => set({ hours })} /><NumberField label="Hourly rate" units={currency} value={f.rate} onChange={(rate) => set({ rate })} />
        <NumberField label="Overheads" units="%" value={f.overheads} onChange={(overheads) => set({ overheads })} hint="Rent, power, thread" /><NumberField label="Profit" units="%" value={f.profit} onChange={(profit) => set({ profit })} />
        <NumberField label="Retail is wholesale times" value={f.retail} onChange={(retail) => set({ retail })} className="col-span-2" />
      </Fields>}>
      {r.ok ? <Answer label="Retail price for one garment" value={m(r.value.retail)} rows={[['Wholesale', m(r.value.wholesale)], ['Cost to make', m(r.value.cost)], ['Materials', m(r.value.materials)], ['Your time', m(r.value.labour)], ['Overheads', m(r.value.overheads)], ['Profit at wholesale', m(r.value.profit)]]} /> : <Problem>{r.error}</Problem>}
    </Calculator>
  )
}

// ── Converter ───────────────────────────────────────────────────────────────
const UNIT_NAMES: Record<LengthUnit, string> = { cm: 'Centimetres', mm: 'Millimetres', in: 'Inches', m: 'Metres', yd: 'Yards' }
const tidy = (n: number) => (n !== 0 && n < 0.001 ? 'under 0.001' : n.toLocaleString('en', { maximumFractionDigits: n >= 100 ? 2 : 3 }))
export function Converter({ units }: { units: Units }) {
  const [f, set] = useStored('convert', { amount: units === 'cm' ? '25' : '10', from: units as string, weight: '150', weightFrom: 'gsm' })
  const from: LengthUnit = f.from in UNIT_NAMES ? (f.from as LengthUnit) : 'cm'
  const n = parseAmount(f.amount), w = parseAmount(f.weight), gsm = f.weightFrom === 'gsm'
  const good = Number.isFinite(n) && n <= 1e9, goodWeight = Number.isFinite(w) && w <= 1e6
  const inches = good ? convertLength(n, from, 'in') : 0
  return (
    <Calculator title="Converter" how="One inch is exactly 2.54 cm and one yard is 36 inches. One ounce per square yard is about 33.9 grams per square metre."
      fields={<Fields>
        <NumberField label="Length" units={from === 'in' ? 'in' : from} value={f.amount} onChange={(amount) => set({ amount })} hint="Fractions such as 2 3/8 work" /><Field label="Measured in"><Select value={from} onChange={(e) => set({ from: e.target.value })}>{Object.entries(UNIT_NAMES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <NumberField label="Fabric weight" value={f.weight} onChange={(weight) => set({ weight })} /><Field label="Weighed in"><Select value={gsm ? 'gsm' : 'oz'} onChange={(e) => set({ weightFrom: e.target.value })}><option value="gsm">g per square metre</option><option value="oz">oz per square yard</option></Select></Field>
      </Fields>}>
      {!good ? <Problem>Enter a length to convert.</Problem> : <div className="relative isolate overflow-hidden rounded-xl border border-line bg-surface shadow-soft"><Pill on="[data-same]" className="-z-1 bg-tape-soft" /><dl className="grid grid-cols-2">
        {([...(Object.keys(UNIT_NAMES) as LengthUnit[]).map((u) => [UNIT_NAMES[u], tidy(convertLength(n, from, u)), u === from] as const), ['Inches, nearest 1/16', `${fraction(inches)}"`, false] as const]).map(([l, v, same]) => <div key={l} data-same={same || undefined} className="min-w-0 border-r border-b border-line px-4 py-3"><dt className="text-sm text-ink-2">{l}</dt><dd className="text-xl font-bold break-words tabular-nums"><Rolling>{v}</Rolling></dd></div>)}
      </dl></div>}
      <div className="mt-4">{goodWeight ? <Answer label={gsm ? 'Ounces per square yard' : 'Grams per square metre'} value={gsm ? num(w / GSM_PER_OZ, 2) : num(w * GSM_PER_OZ, 1)} /> : <Problem>Enter a fabric weight to convert.</Problem>}</div>
    </Calculator>
  )
}

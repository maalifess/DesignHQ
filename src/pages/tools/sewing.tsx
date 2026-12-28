import { cx, Field, Segmented, Select } from '@/ui'
import { num } from '@/lib/format'
import { buttonSpacing, circleSkirt, gathers, pleats, shopLength, type Fraction, type PleatKind } from './maths'
import { allowance, Answer, Calculator, cloth, count, Fields, Label, length, Notice, NumberField, Problem, show, useDrawing, useStored, type Units } from './parts'

const pick = (units: Units, cm: string, inches: string) => (units === 'cm' ? cm : inches)

// ── Circle skirt ────────────────────────────────────────────────────────────
const FULLNESS: [string, string][] = [['1', 'Full circle'], ['0.75', 'Three-quarter circle'], ['0.5', 'Half circle'], ['0.25', 'Quarter circle']]
export function CircleSkirt({ units }: { units: Units }) {
  const [f, set] = useStored(`skirt-${units}`, { fraction: '1', waist: pick(units, '70', '28'), length: pick(units, '60', '24'), seam: pick(units, '1', '3/8'), hem: pick(units, '2', '3/4'), width: pick(units, '150', '60') })
  const fraction = Number(f.fraction) as Fraction
  const r = circleSkirt({ waist: length(f.waist, units), length: length(f.length, units), fraction, seam: allowance(f.seam, units), hem: allowance(f.hem, units), fabricWidth: length(f.width, units) })
  const s = r.ok ? r.value : null, drawing = useDrawing(r.ok)
  const how = s?.lay && (s.lay.pieces === 1 ? 'in one piece' : `as ${s.lay.pieces} ${s.lay.piece === 'half' ? 'half circles' : 'quarter circles'}, joined at the sides`)
  return (
    <Calculator title="Circle skirt" how={'Waist radius is the waist divided by 2π and by how much of a circle you are cutting. Length and hem are added outside it, and the waist seam is taken inside.'}
      fields={<Fields>
        <Field label="Fullness" className="col-span-2"><Select value={f.fraction} onChange={(e) => set({ fraction: e.target.value })}>{FULLNESS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <NumberField label="Waist" units={units} value={f.waist} onChange={(waist) => set({ waist })} /><NumberField label="Skirt length" units={units} value={f.length} onChange={(v) => set({ length: v })} />
        <NumberField label="Seam allowance" units={units} value={f.seam} onChange={(seam) => set({ seam })} /><NumberField label="Hem allowance" units={units} value={f.hem} onChange={(hem) => set({ hem })} />
        <NumberField label="Fabric width" units={units} value={f.width} onChange={(width) => set({ width })} className="col-span-2" />
      </Fields>}>
      {!s ? <Problem>{!r.ok && r.error}</Problem> : <>
        <Answer label="Waist radius" value={show(s.radius, units)} rows={[['Cut the waist curve at', show(s.waistCut, units)], ['Cut the hem curve at', show(s.hemCut, units)], ['Finished hem, all the way round', cloth(s.hemRound, units)], ...(s.lay ? [['Fabric length', cloth(shopLength(s.lay.fabricLength, units), units)] as [string, string]] : [])]} />
        <SkirtDiagram fraction={fraction} waist={s.waistCut} hem={s.hemCut} radius={s.radius} units={units} drawing={drawing} />
        {s.lay ? <Notice>Fits this fabric {how}.</Notice> : <Notice bad>Too long for this fabric width.{s.longestThatFits > 0 ? ` The longest that fits is ${show(s.longestThatFits, units)}.` : ''} You could use wider cloth or add a seam across the skirt.</Notice>}
      </>}
    </Calculator>
  )
}
const after = (ms: number) => ({ animationDelay: `${ms}ms` })
function SkirtDiagram({ fraction, waist, hem, radius, units, drawing }: { fraction: Fraction; waist: number; hem: number; radius: number; units: Units; drawing: boolean }) {
  const at = (r: number, turn: number) => [r * Math.cos(turn * 2 * Math.PI), r * Math.sin(turn * 2 * Math.PI)] as const
  const arc = (r: number, sweep: 0 | 1) => { const steps = 4 * fraction; return Array.from({ length: steps }, (_, i) => { const [x, y] = at(r, (sweep ? i + 1 : steps - i - 1) / 4); return `A${r} ${r} 0 0 ${sweep} ${x} ${y}` }).join('') }
  const [ex, ey] = at(waist, fraction)
  const d = fraction === 1 ? `M${hem} 0${arc(hem, 1)}ZM${waist} 0${arc(waist, 0)}Z` : `M${hem} 0${arc(hem, 1)}L${ex} ${ey}${arc(waist, 0)}Z`
  const left = fraction >= 0.5 ? -hem : 0, top = fraction >= 0.75 ? -hem : -hem * 0.12
  const pad = hem * 0.06, w = hem - left, h = hem - top, size = Math.max(w, h) * 0.05
  // Lines are measured in the drawing's own units: a line that keeps its width while scaling can't be drawn in evenly.
  const px = (h + pad * 2) / 320, line = drawing ? 'draw-in' : undefined, soft = drawing ? 'fade-in' : undefined
  const [ax, ay] = at(waist, 0.125), [bx, by] = at(hem, 0.125), [mx, my] = at((waist + hem) / 2, 0.125)
  return (
    <svg viewBox={`${left - pad} ${top - pad} ${w + pad * 2} ${h + pad * 2}`} role="img" aria-label={`Diagram of the skirt piece: inner curve ${show(waist, units)}, outer curve ${show(hem, units)} from the centre`} className="mx-auto mt-5 max-h-80 w-full">
      <path d={d} fillRule="evenodd" className={cx('fill-blush', soft)} style={after(250)} /><path d={d} pathLength={1} fill="none" className={cx('stroke-accent', line)} strokeWidth={2 * px} />
      <path d={`M${radius} 0${arc(radius, 1)}`} fill="none" className={cx('stroke-accent', soft)} style={after(450)} strokeDasharray={`${5 * px} ${4 * px}`} strokeWidth={1.2 * px} />
      <path d={fraction === 1 ? `M0 0L${bx} ${by}` : `M0 0H${waist}M${ax} ${ay}L${bx} ${by}`} pathLength={1} className={cx('stroke-chalk', line)} style={after(350)} strokeWidth={1.8 * px} />
      <g className={soft} style={after(500)}><circle r={size * 0.22} className="fill-chalk" /><circle cx={ax} cy={ay} r={size * 0.22} className="fill-chalk" /><circle cx={bx} cy={by} r={size * 0.22} className="fill-chalk" />
      <Label x={mx} y={my} size={size}>{show(hem - waist, units)}</Label>
      <Label x={fraction === 1 ? 0 : Math.max(waist / 2, size * 1.5)} y={fraction === 1 ? -waist - size * 0.9 : -size * 0.9} size={size}>{show(waist, units)}</Label></g>
    </svg>
  )
}

// ── Gathers and pleats ──────────────────────────────────────────────────────
type Style = 'gathers' | PleatKind
export function GathersAndPleats({ units }: { units: Units }) {
  const [f, set] = useStored(`pleats-${units}`, { style: 'gathers', finished: pick(units, '72', '28'), ratio: '2', count: '12', depth: pick(units, '3', '1'), seam: pick(units, '1.5', '5/8'), width: pick(units, '140', '54') })
  const style: Style = f.style === 'knife' || f.style === 'box' ? f.style : 'gathers'
  const finished = length(f.finished, units), seam = allowance(f.seam, units)
  const g = gathers({ finished, ratio: count(f.ratio), seam, fabricWidth: length(f.width, units) })
  const p = pleats({ finished, kind: style === 'box' ? 'box' : 'knife', count: count(f.count), depth: length(f.depth, units), seam })
  const drawing = useDrawing(style !== 'gathers' && p.ok)
  return (
    <Calculator title="Gathers and pleats" how={style === 'gathers' ? 'Fabric needed is the finished width times the fullness, plus seam allowances for each width you join.' : `Fabric needed is the finished width plus ${style === 'knife' ? 'twice' : 'four times'} the depth for every pleat, plus a seam allowance at each end.`}
      fields={<Fields>
        <Segmented className="col-span-2 justify-self-start" label="Style" value={style} onChange={(v) => set({ style: v })} options={[{ value: 'gathers', label: 'Gathers' }, { value: 'knife', label: 'Knife pleats' }, { value: 'box', label: 'Box pleats' }]} />
        <NumberField label="Finished width" units={units} value={f.finished} onChange={(v) => set({ finished: v })} className="col-span-2" />
        {style === 'gathers' ? <><NumberField label="Fullness" value={f.ratio} onChange={(ratio) => set({ ratio })} hint="1.5 is soft, 2 is usual, 3 is very full" /><NumberField label="Fabric width" units={units} value={f.width} onChange={(width) => set({ width })} /></>
          : <><NumberField label="Number of pleats" value={f.count} onChange={(v) => set({ count: v })} /><NumberField label="Pleat depth" units={units} value={f.depth} onChange={(depth) => set({ depth })} hint="Fold to hidden fold" /></>}
        <NumberField label="Seam allowance" units={units} value={f.seam} onChange={(v) => set({ seam: v })} className="col-span-2" />
      </Fields>}>
      {style === 'gathers' ? (g.ok ? <><Answer label="Cut width" value={show(g.value.cut, units)} rows={[['Gathered from', show(g.value.flat, units)], ['Gathered to', show(finished, units)], ['Widths of fabric to join', String(g.value.widths)]]} />
        {g.value.widths > 1 && <Notice>One width of this fabric isn’t enough. Join {g.value.widths} widths; the extra seam allowances are included.</Notice>}</> : <Problem>{g.error}</Problem>)
        : p.ok ? <><Answer label="Cut width" value={show(p.value.cut, units)} rows={[['Between pleat folds', show(p.value.spacing, units)], ['Fabric in each pleat', show(p.value.takeUp, units)], ['Without seam allowance', show(p.value.flat, units)], ['Fullness', `${num(p.value.fullness, 2)} times`]]} />
          <PleatDiagram kind={style} spacing={p.value.spacing} takeUp={p.value.takeUp} repeats={Math.min(3, count(f.count))} units={units} drawing={drawing} />
          {p.value.overlap && <Notice>These pleats are deeper than the space between them, so they overlap at the back and will be bulky. Use fewer or shallower pleats to avoid that.</Notice>}</> : <Problem>{p.error}</Problem>}
    </Calculator>
  )
}
/** The flat fabric with its marks: plain parts show, striped parts fold away. */
function PleatDiagram({ kind, spacing, takeUp, repeats, units, drawing }: { kind: PleatKind; spacing: number; takeUp: number; repeats: number; units: Units; drawing: boolean }) {
  const one = spacing + takeUp, total = one * repeats, k = 300 / total
  // A box pleat hides half its fabric on each side of the part that shows.
  const before = kind === 'box' ? takeUp / 2 : 0
  const line = drawing ? 'draw-in' : undefined, soft = drawing ? 'fade-in' : undefined
  return (
    <figure className="mt-5 rounded-xl border border-line bg-surface p-3 shadow-soft">
      <svg viewBox="-1 -1 302 92" role="img" aria-label={`Marking guide: ${show(spacing, units)} shows, then ${show(takeUp, units)} folds away`} className="w-full">
        <defs><pattern id="fold-away" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" className="fill-chalk-soft" /><path d="M0 0V6" className="stroke-chalk" strokeWidth="1.6" /></pattern></defs>
        <rect width={300} height={62} fill="url(#fold-away)" className={drawing ? 'tape-in' : undefined} />
        {Array.from({ length: repeats }, (_, i) => { const x = (i * one + before) * k; return <g key={i}><rect x={x} width={spacing * k} height={62} className={cx('fill-blush', soft)} style={after(150 + i * 90)} />{[x, x + spacing * k].map((at, n) => <path key={n} d={`M${at} 0V62`} pathLength={1} className={cx('stroke-accent', line)} style={after(150 + i * 90 + n * 40)} strokeWidth={1.6} />)}</g> })}
        {kind === 'box' && Array.from({ length: repeats }, (_, i) => <path key={i} d={`M${(i * one + takeUp / 4) * k} 0V62M${(i * one + one - takeUp / 4) * k} 0V62`} className={cx('stroke-chalk', soft)} style={after(500)} strokeDasharray="4 3" />)}
        {kind === 'knife' && Array.from({ length: repeats }, (_, i) => <path key={i} d={`M${(i * one + spacing + takeUp / 2) * k} 0V62`} className={cx('stroke-chalk', soft)} style={after(500)} strokeDasharray="4 3" />)}
        <rect width={300} height={62} fill="none" className="stroke-ink-2" />
        <Label x={(before + spacing / 2) * k} y={78} size={11}>{show(spacing, units)}</Label>
        {kind === 'knife' ? <Label x={(spacing + takeUp / 2) * k} y={78} size={11}>{show(takeUp, units)}</Label> : repeats > 1 && <Label x={(one)  * k} y={78} size={11}>{show(takeUp, units)}</Label>}
      </svg>
      <figcaption className="text-sm text-ink-2">Mark the fabric like this. Plain parts show, striped parts fold away along the dashed line.</figcaption>
    </figure>
  )
}

// ── Buttons ─────────────────────────────────────────────────────────────────
export function ButtonSpacing({ units }: { units: Units }) {
  const [f, set] = useStored(`buttons-${units}`, { opening: pick(units, '60', '24'), first: pick(units, '2', '3/4'), last: pick(units, '8', '3'), count: '6' })
  const opening = length(f.opening, units)
  const r = buttonSpacing({ opening, first: allowance(f.first, units), last: allowance(f.last, units), count: count(f.count) })
  const drawing = useDrawing(r.ok)
  return (
    <Calculator title="Button spacing" how="The distance between the first and last buttons, divided by the number of gaps between them."
      fields={<Fields>
        <NumberField label="Opening length" units={units} value={f.opening} onChange={(v) => set({ opening: v })} /><NumberField label="Number of buttons" value={f.count} onChange={(v) => set({ count: v })} />
        <NumberField label="Top edge to first button" units={units} value={f.first} onChange={(first) => set({ first })} /><NumberField label="Last button to bottom edge" units={units} value={f.last} onChange={(last) => set({ last })} />
      </Fields>}>
      {!r.ok ? <Problem>{r.error}</Problem> : <>
        <Answer label="Between button centres" value={r.value.positions.length === 1 ? 'Just one button' : show(r.value.spacing, units)} />
        <div className="mt-5 flex gap-5">
          <svg viewBox="0 0 48 260" aria-hidden className="h-72 shrink-0"><rect x={4} y={2} width={40} height={256} rx={2} className="fill-surface stroke-line-strong" /><path d="M24 2V258" className="stroke-line" strokeDasharray="4 4" />
            {r.value.positions.map((y, i) => { const cy = 2 + (y / opening) * 256, rad = Math.min(7, Math.max(1.5, (r.value.spacing / opening) * 256 * 0.4 || 7)); return <circle key={i} cx={24} cy={cy} r={rad} className={cx('origin-center fill-tape stroke-ink [transform-box:fill-box]', drawing && 'pop-in')} style={after(100 + Math.min(i, 9) * 55)} /> })}</svg>
          <div className="min-w-0 flex-1"><h3 className="font-semibold">Mark from the top edge</h3><ol className="mt-1.5 max-h-64 list-inside list-decimal columns-2 gap-4 overflow-y-auto">{r.value.positions.map((y, i) => <li key={i} className="py-0.5 tabular-nums">{show(y, units)}</li>)}</ol></div>
        </div>
      </>}
    </Calculator>
  )
}

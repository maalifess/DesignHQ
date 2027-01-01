import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, ImagePlus, Layers2, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useLooks, useProjectMap } from '@/lib/db'
import { useGarmentTypes } from '@/lib/garments'
import { colourName, isHex, uploadImage } from '@/lib/images'
import { Pill, useGlide } from '@/lib/motion'
import type { Swatch } from '@/lib/types'
import { Button, cx, Dialog, Field, IconButton, Input, Menu, ProjectSelect, Segmented, Select, Switch, Textarea } from '@/ui'
import { isShape, isStroke, type Engine } from './engine'
import { GUIDE_IDS, GUIDES, type GuideId } from './guides'
import { newLayer, PAPERS, type Layer, type MeasureItem, type PaperId, type TextItem } from './model'
import type { Details } from './saver'

/** Re-renders when the drawing surface changes. */
export function useEngine(e: Engine) { useSyncExternalStore(e.subscribe, e.snapshot); return e }

const RANGE = 'block h-9 w-full touch:h-11 cursor-pointer appearance-none rounded-md bg-transparent [&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-line-strong/60 [&::-webkit-slider-thumb]:-mt-1.75 [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-surface [&::-webkit-slider-thumb]:bg-wine [&::-webkit-slider-thumb]:shadow-lift [&::-webkit-slider-thumb]:transition-[scale] [&::-webkit-slider-thumb]:duration-200 active:[&::-webkit-slider-thumb]:scale-118 [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-line-strong/60 [&::-moz-range-thumb]:size-4.5 [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-surface [&::-moz-range-thumb]:bg-wine'
const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-sm font-semibold">{children}</h3>
export function Slider({ label, value, min, max, onChange, show, bare, className }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; show: string; bare?: boolean; className?: string }) {
  return (
    <label className={cx('block min-w-0', className)}>
      <span className={bare ? 'sr-only' : 'mb-0.5 flex justify-between text-sm font-semibold'}>{label}<span className="font-normal text-ink-2 tabular-nums">{show}</span></span>
      <input type="range" aria-label={label} aria-valuetext={show} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className={RANGE} />
    </label>
  )
}
// Sizes run from hairline to very broad; squaring gives fine control at the thin end.
const toSlide = (v: number) => Math.round(Math.sqrt((v - 1) / 199) * 100), fromSlide = (v: number) => Math.max(1, Math.round((1 + (v / 100) ** 2 * 199) * 2) / 2)
export const SizeSlider = ({ engine, bare, className }: { engine: Engine; bare?: boolean; className?: string }) => <Slider bare={bare} className={className} label="Size" min={0} max={100} value={toSlide(engine.brush.size)} show={`${engine.brush.size}`} onChange={(v) => engine.setBrush({ size: fromSlide(v) })} />

const BASICS: Swatch[] = ['#2a1019', '#5b5560', '#a9a7b4', '#ffffff', '#7a0c26', '#c94f6d', '#e8b7a0', '#c98a5e', '#6b4a3a', '#f5c330', '#3f7a53', '#2f5f8f'].map((hex) => ({ hex, name: colourName(hex) }))
function Colours({ list, value, onPick }: { list: Swatch[]; value: string; onPick: (hex: string) => void }) {
  return <div className="-mx-1 flex flex-wrap">{list.map((c, i) => <button key={`${c.hex}${i}`} type="button" title={c.name} aria-label={`Use ${c.name}`} aria-pressed={c.hex.toLowerCase() === value.toLowerCase()} onClick={() => onPick(c.hex)} className="group size-10 rounded-full p-1.5"><span className="block size-full rounded-full border border-edge outline-0 outline-offset-0 outline-chalk transition-[scale,outline-width,outline-offset] duration-200 ease-out group-hover:scale-112 group-active:scale-90 group-aria-pressed:outline-3 group-aria-pressed:outline-offset-2" style={{ background: c.hex }} /></button>)}</div>
}
function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <div className="flex items-center gap-2">
      <input type="color" aria-label={label} value={isHex(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} className="h-10.5 w-14 shrink-0 cursor-pointer rounded-md border border-line-strong/70 bg-surface p-1" />
      <input aria-label={`${label} code`} value={typed ?? value} maxLength={7} spellCheck={false} onChange={(e) => { const v = e.target.value.trim(), hex = v.startsWith('#') ? v : `#${v}`; setTyped(e.target.value); if (isHex(hex)) onChange(hex.toLowerCase()) }} onBlur={() => setTyped(null)} className="control tabular-nums" />
    </div>
  )
}

export function BrushPanel({ engine, projectId }: { engine: Engine; projectId: string | null }) {
  useEngine(engine)
  const palette = useProjectMap().get(projectId ?? '')?.palette ?? []
  const { tool, brush } = engine, erasing = tool === 'eraser'
  const sized = isStroke(tool) || isShape(tool)
  return (
    <div className="space-y-5">
      {sized && <div className="space-y-2">
        <SizeSlider engine={engine} />
        {!erasing && <Slider label="Strength" min={5} max={100} value={Math.round(brush.opacity * 100)} show={`${Math.round(brush.opacity * 100)}%`} onChange={(v) => engine.setBrush({ opacity: v / 100 })} />}
      </div>}
      {(tool === 'rect' || tool === 'ellipse') && <Switch label="Filled shape" checked={engine.fill} onChange={(fill) => engine.set({ fill })} />}
      {!erasing && <>
        <div><Heading>Colour</Heading><ColourField label="Colour" value={engine.color} onChange={(c) => engine.setColor(c)} /></div>
        {palette.length > 0 && <div><Heading>Collection palette</Heading><Colours list={palette} value={engine.color} onPick={(c) => engine.setColor(c)} /></div>}
        <div><Heading>Basics</Heading><Colours list={BASICS} value={engine.color} onPick={(c) => engine.setColor(c)} /></div>
        {engine.recent.length > 0 && <div><Heading>Recent</Heading><Colours list={engine.recent.map((hex) => ({ hex, name: colourName(hex) }))} value={engine.color} onPick={(c) => engine.setColor(c)} /></div>}
      </>}
      {engine.penSeen && <Switch label="Draw with a finger too" hint="Off while you use a pen, so your palm leaves no marks." checked={engine.fingerDraws} onChange={(fingerDraws) => engine.set({ fingerDraws })} />}
    </div>
  )
}

// ── Layers ──────────────────────────────────────────────────────────────────
function Thumb({ engine, layer }: { engine: Engine; layer: Layer }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height, background } = engine.doc, k = 40 / Math.max(width, height)
  useEffect(() => { if (ref.current) engine.thumb(layer, ref.current) }, [engine, layer.items, width, height, background]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="flex size-11 shrink-0 items-center justify-center"><canvas ref={ref} width={width * k * 2} height={height * k * 2} style={{ width: width * k, height: height * k, background }} className="border border-line-strong/60" aria-hidden /></span>
}
function LayerRow({ engine, layer, index }: { engine: Engine; layer: Layer; index: number }) {
  const [name, setName] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const renaming = name !== null, active = engine.layer.id === layer.id, top = index === engine.doc.layers.length - 1
  useEffect(() => { if (renaming) input.current?.select() }, [renaming])
  const done = () => { const v = name?.trim(); if (v && v !== layer.name) engine.editLayer(layer.id, { name: v.slice(0, 60) }); setName(null) }
  return (
    <li data-flip={layer.id} className={cx('rounded-lg border transition-colors duration-200', active ? 'border-chalk bg-chalk-soft/50' : 'border-transparent')}>
      <div className="flex items-center">
        <IconButton icon={layer.visible ? Eye : EyeOff} label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`} onClick={() => engine.editLayer(layer.id, { visible: !layer.visible })} className={cx(!layer.visible && 'text-ink-2')} />
        {renaming ? <input ref={input} aria-label="Layer name" value={name} onChange={(e) => setName(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { e.stopPropagation(); setName(null) } }} className="control mx-1 my-1 min-w-0 flex-1" />
          : <button type="button" aria-pressed={active} aria-label={`Draw on ${layer.name}`} onClick={() => engine.set({ layerId: layer.id })} onDoubleClick={() => setName(layer.name)} className={cx('flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left transition-opacity duration-200', !layer.visible && 'opacity-60')}><Thumb engine={engine} layer={layer} /><span className="min-w-0 flex-1 truncate font-medium">{layer.name}</span>{layer.locked && <Lock className="pop-in size-3.5 shrink-0 text-ink-2" aria-label="Locked" />}</button>}
        <Menu label={`More for ${layer.name}`} items={[
          { label: 'Rename', icon: Pencil, onSelect: () => setName(layer.name) },
          { label: layer.locked ? 'Unlock' : 'Lock', icon: layer.locked ? LockOpen : Lock, onSelect: () => engine.editLayer(layer.id, { locked: !layer.locked }) },
          { label: 'Duplicate layer', icon: Copy, onSelect: () => { engine.set({ layerId: layer.id }); engine.addLayer({ ...layer, id: crypto.randomUUID(), name: `${layer.name} copy`, locked: false }) } },
          index > 0 && { label: 'Merge with layer below', icon: Layers2, onSelect: () => engine.mergeDown(layer.id) },
          { label: 'Delete layer', icon: Trash2, danger: true, onSelect: () => engine.removeLayer(layer.id) },
        ]} />
      </div>
      {active && <div className="fade-in flex items-end gap-1 px-2 pb-1.5">
        <Slider className="flex-1" label="Layer strength" min={0} max={100} value={Math.round(layer.opacity * 100)} show={`${Math.round(layer.opacity * 100)}%`} onChange={(v) => engine.editLayer(layer.id, { opacity: v / 100 }, `opacity-${layer.id}`)} />
        <IconButton icon={ArrowUp} label="Move layer up" disabled={top} onClick={() => engine.moveLayer(layer.id, 1)} /><IconButton icon={ArrowDown} label="Move layer down" disabled={index === 0} onClick={() => engine.moveLayer(layer.id, -1)} />
      </div>}
    </li>
  )
}
export function LayersPanel({ engine }: { engine: Engine }) {
  useEngine(engine)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const { doc } = engine, empty = doc.layers.every((l) => !l.items.length), glide = useGlide<HTMLOListElement>()
  const addPicture = async (f?: File) => { if (!f) return; setBusy(true); const up = await uploadImage(f, 'sketches'); if (up) await engine.addPicture(up.path); setBusy(false) }
  return (
    <div className="space-y-5">
      <div>
        <div className="mb-3 flex flex-wrap gap-2"><Button size="sm" icon={Plus} onClick={() => engine.addLayer(newLayer(`Layer ${doc.layers.length + 1}`))}>Add layer</Button><Button size="sm" icon={ImagePlus} busy={busy} onClick={() => file.current?.click()}>Add picture</Button></div>
        <input ref={file} type="file" accept="image/*" aria-label="Picture for a new layer" tabIndex={-1} className="sr-only" onChange={(e) => { void addPicture(e.target.files?.[0]); e.target.value = '' }} />
        <ol ref={glide} className="relative space-y-0.5" aria-label="Layers, top first">{doc.layers.map((l, i) => <LayerRow key={l.id} engine={engine} layer={l} index={i} />).reverse()}</ol>
      </div>
      <div className="space-y-3 border-t border-line pt-4">
        <Field label="Figure guide"><Select value={doc.guide ?? ''} onChange={(e) => engine.change({ ...doc, guide: (e.target.value || null) as GuideId | null, guideVisible: true })}><option value="">No guide</option>{GUIDE_IDS.map((g) => <option key={g} value={g}>{GUIDES[g].name}</option>)}</Select></Field>
        {doc.guide && <div className="fade-in"><Switch label="Show the guide" checked={doc.guideVisible} onChange={(guideVisible) => engine.change({ ...doc, guideVisible })} /></div>}
        <div><Heading>Paper colour</Heading><ColourField label="Paper colour" value={doc.background} onChange={(background) => engine.change({ ...engine.doc, background }, 'paper')} /></div>
        {empty && <Field label="Paper shape"><Select value={(Object.keys(PAPERS) as PaperId[]).find((p) => PAPERS[p][0] === doc.width && PAPERS[p][1] === doc.height) ?? ''} onChange={(e) => { const [width, height] = PAPERS[e.target.value as PaperId]; engine.change({ ...doc, width, height }) }}><PaperOptions /></Select></Field>}
      </div>
    </div>
  )
}
const PaperOptions = () => <><option value="portrait">Portrait</option><option value="landscape">Landscape</option><option value="square">Square</option></>

export function DetailsPanel({ details, onChange, onTrash }: { details: Details; onChange: (d: Partial<Details>) => void; onTrash?: () => void }) {
  const garments = useGarmentTypes()
  const { rows } = useLooks(), inStudio = useProjectMap().has(details.project_id ?? '')
  const looks = rows.filter((l) => l.project_id === details.project_id || l.id === details.look_id)
  const types = details.garment_type && !garments.includes(details.garment_type) ? [details.garment_type, ...garments] : garments
  return (
    <div className="space-y-4">
      <Field label="Title"><Input value={details.title} maxLength={200} placeholder="Untitled sketch" onChange={(e) => onChange({ title: e.target.value })} /></Field>
      <Field label="Collection"><ProjectSelect value={details.project_id} onChange={(project_id) => onChange({ project_id, ...(project_id !== details.project_id && { look_id: null }) })} /></Field>
      {inStudio && <Field label="Look" hint={looks.length ? undefined : 'This collection has no looks yet.'}><Select value={details.look_id ?? ''} disabled={!looks.length} onChange={(e) => onChange({ look_id: e.target.value || null })}><option value="">No look</option>{looks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>}
      <Field label="Garment"><Select value={details.garment_type ?? ''} onChange={(e) => onChange({ garment_type: e.target.value })}><option value="">Not set</option>{types.map((t) => <option key={t}>{t}</option>)}</Select></Field>
      <Field label="Notes"><Textarea rows={5} value={details.notes} placeholder="Fabric, trims, how it moves" onChange={(e) => onChange({ notes: e.target.value })} /></Field>
      <Switch label="Favourite" checked={details.favourite} onChange={(favourite) => onChange({ favourite })} />
      {onTrash && <Button variant="danger" size="sm" icon={Trash2} onClick={onTrash}>Move to trash</Button>}
    </div>
  )
}

// ── Dialogs ─────────────────────────────────────────────────────────────────
export function StartDialog({ onStart, onClose }: { onStart: (paper: PaperId, guide: GuideId | null) => void; onClose: () => void }) {
  const [paper, setPaper] = useState<PaperId>('portrait'), [guide, setGuide] = useState<GuideId | null>(null)
  return (
    <Dialog open onClose={onClose} title="New sketch" size="lg" onSubmit={() => onStart(paper, guide)} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Start drawing</Button></>}>
      <Heading>Paper</Heading>
      <Segmented label="Paper" value={paper} onChange={setPaper} options={[{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }, { value: 'square', label: 'Square' }]} className="mb-5 w-fit" />
      <Heading>Figure to draw over</Heading>
      <div role="group" aria-label="Figure to draw over" className="relative isolate grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Pill on="[aria-pressed=true]" className="-z-1 rounded-xl border-2 border-wine bg-blush/45" />
        {[null, ...GUIDE_IDS].map((g) => (
          <button key={g ?? 'none'} type="button" aria-pressed={guide === g} onClick={() => setGuide(g)} className={cx('group flex flex-col items-center rounded-xl border-2 pb-2 text-sm font-semibold transition-colors duration-200', guide === g ? 'border-transparent text-accent' : 'border-line hover:border-line-strong')}>
            <span className="flex h-36 w-full items-center justify-center text-chalk sm:h-44">{g && <svg viewBox="-240 60 480 1480" className="h-full py-2 transition-[scale] duration-350 ease-out group-hover:scale-104" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{GUIDES[g].outline.map((d, i) => <path key={i} d={d} pathLength="1" className="draw-in" style={{ animationDelay: `${120 + i * 45}ms` }} />)}</svg>}</span>
            {g ? GUIDES[g].name : 'Blank'}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-ink-2">The figure is a faint guide under your drawing. You can hide or change it at any time, and it stays out of downloads unless you ask for it.</p>
    </Dialog>
  )
}
export function TextDialog({ item, onDone, onClose }: { item?: TextItem; onDone: (text: string, size: number) => void; onClose: () => void }) {
  const [text, setText] = useState(item?.text ?? ''), [size, setSize] = useState(String(item?.size ?? 40))
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const sizes = [{ value: '26', label: 'Small' }, { value: '40', label: 'Medium' }, { value: '64', label: 'Large' }, { value: '104', label: 'Extra large' }]
  return (
    <Dialog open onClose={onClose} title={item ? 'Edit text' : 'Add text'} size="sm" onSubmit={() => { if (text.trim()) onDone(text.trimEnd(), Number(size)) }} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!text.trim()}>{item ? 'Save text' : 'Add text'}</Button></>}>
      <div className="space-y-4"><Field label="Text"><Textarea ref={ref} rows={3} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} /></Field><Segmented label="Text size" value={size} onChange={setSize} options={sizes} /></div>
    </Dialog>
  )
}
export function MeasureDialog({ item, onDone, onClose }: { item?: MeasureItem; onDone: (label: string) => void; onClose: () => void }) {
  const [label, setLabel] = useState(item?.label ?? '')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return (
    <Dialog open onClose={onClose} title={item ? 'Edit measurement' : 'Add measurement'} size="sm" onSubmit={() => onDone(label.trim())} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{item ? 'Save measurement' : 'Add measurement'}</Button></>}>
      <Field label="Label" hint="Leave it empty for a plain line."><Input ref={ref} value={label} maxLength={40} placeholder="Hem width 92 cm" onChange={(e) => setLabel(e.target.value)} /></Field>
    </Dialog>
  )
}
export function ExportDialog({ hasGuide, onExport, onClose }: { hasGuide: boolean; onExport: (o: { background: boolean; guide: boolean }) => Promise<void>; onClose: () => void }) {
  const [clear, setClear] = useState(false), [guide, setGuide] = useState(false), [busy, setBusy] = useState(false)
  return (
    <Dialog open onClose={onClose} title="Download sketch" size="sm" onSubmit={() => { setBusy(true); void onExport({ background: !clear, guide }).finally(() => setBusy(false)) }} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>Download PNG</Button></>}>
      <div className="space-y-4"><Switch label="Transparent background" hint="For placing the sketch on a mood board or a page." checked={clear} onChange={setClear} />{hasGuide && <Switch label="Include the figure guide" checked={guide} onChange={setGuide} />}</div>
    </Dialog>
  )
}
export function KeysDialog({ keys, onClose }: { keys: [string, string][]; onClose: () => void }) {
  return <Dialog open onClose={onClose} title="Keyboard shortcuts" size="md"><dl className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{keys.map(([k, what]) => <div key={what} className="flex items-center justify-between gap-3"><dt>{what}</dt><dd><kbd className="rounded-md border border-line bg-sunk px-2 py-0.5 text-sm font-semibold whitespace-nowrap shadow-[0_1px_0_var(--line-strong)]">{k}</kbd></dd></div>)}</dl></Dialog>
}

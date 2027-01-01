import { ArrowLeft, Circle, Copy, Download, Ellipsis, Eraser, FlipHorizontal2, Heart, Highlighter, Keyboard, Layers, Maximize, Minus, MousePointer2, PanelRight, Pencil, PencilOff, PenTool, Plus, Redo2, Ruler, SlidersHorizontal, Slash, Spline, Square, Trash2, Type, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { upgradeLegacyImages } from '@/lib/legacy'
import { queryClient, restoreRow, trashRow, useLooks, useRow } from '@/lib/db'
import { downloadPng } from '@/lib/download'
import { fadeAway, Pill } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { SketchFull } from '@/lib/types'
import { Button, cx, EmptyState, ErrorState, IconButton, LinkButton, Menu, Segmented, Spinner, type Icon } from '@/ui'
import { Engine, isShape, isStroke } from './engine'
import { docFromPicture, newDoc, PAPERS, readDoc, type Doc, type ToolId } from './model'
import { BrushPanel, DetailsPanel, ExportDialog, KeysDialog, LayersPanel, MeasureDialog, SizeSlider, StartDialog, TextDialog, useEngine } from './panels'
import { flatten, loadPicture, loadPictures, pictureSize, toPng } from './render'
import { inflight, Saver, type Details, type SaveStatus, unsaved } from './saver'

export default function SketchEditor() {
  const { id = 'new' } = useParams(), { key } = useLocation()
  return id === 'new' ? <NewSketch key={key} /> : <SavedSketch key={id} id={id} />
}

function NewSketch() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [doc, setDoc] = useState<Doc | null>(null)
  const back = () => { if ((history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate('/sketchbook', { replace: true }) }
  useTitle('New sketch')
  if (!doc) return <StartDialog onClose={back} onStart={(paper, guide) => setDoc({ ...newDoc(...PAPERS[paper]), guide })} />
  return <Editor doc={doc} row={null} project={params.get('project')} look={params.get('look')} />
}

/** Loads the sketch once. After that the editor's own copy is the truth, so a refresh can't replace what she is drawing. */
function SavedSketch({ id }: { id: string }) {
  const [ready, setReady] = useState(false), [open, setOpen] = useState<{ row: SketchFull; doc: Doc } | null>(null), [problem, setProblem] = useState<string | null>(null), [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    void Promise.resolve(inflight.get(id)).catch(() => {}).then(() => unsaved.get(id)?.flush()).then(() => {
      if (!live) return
      if (unsaved.has(id)) return setProblem('Your last changes to this sketch are still waiting to be saved. Check your connection, then try again.')
      queryClient.removeQueries({ queryKey: ['sketches', 'one', id] }); setReady(true)
    })
    return () => { live = false }
  }, [id, tries])
  const { row, loading, error, retry } = useRow('sketches', ready && !open ? id : null)
  useEffect(() => {
    if (!row || row.deleted_at || open) return
    let live = true
    const ready = (doc: Doc) => { if (live) setOpen({ row, doc }) }
    const saved = readDoc(row.document)
    if (saved) ready(saved)
    // Drawn in the first version and not moved to its new place yet: never open that as a blank page.
    else if (!row.image_path && (row as { image_url?: string | null }).image_url) void upgradeLegacyImages().catch(() => {}).then(() => retry()).then((r) => { if (live && !r.data?.image_path) setProblem('This sketch’s picture could not be opened. Check your connection and try again.') })
    else if (!row.image_path) ready(newDoc(...PAPERS.portrait))
    else void loadPicture(row.image_path).then((ok) => { const s = pictureSize(row.image_path!); if (ok && s) ready(docFromPicture(row.image_path!, s.w, s.h)); else if (live) setProblem('This sketch’s picture could not be opened. Check your connection and try again.') })
    return () => { live = false }
  }, [row, open, tries, retry])
  useTitle(open?.row.title || 'Sketch')
  if (open) return <Editor doc={open.doc} row={open.row} project={null} look={null} />
  if (error) return <ErrorState message={error} retry={retry} />
  if (problem) return <ErrorState message={problem} retry={() => { setProblem(null); setTries((n) => n + 1) }} />
  if (!ready || loading || (row && !row.deleted_at)) return <Spinner label="Opening the sketch" />
  if (row) return <EmptyState icon={Trash2} title="This sketch is in the trash" action={<><Button variant="primary" onClick={() => void restoreRow('sketches', id).then((ok) => { if (ok) void retry() })}>Restore sketch</Button><LinkButton to="/sketchbook">Back to the sketchbook</LinkButton></>}>{row.title}</EmptyState>
  return <EmptyState icon={PencilOff} title="That sketch isn’t here" action={<LinkButton to="/sketchbook">Back to the sketchbook</LinkButton>}>It may have been deleted.</EmptyState>
}

type Tool = { id: ToolId; label: string; key: string; icon: Icon }
const TOOLS: Tool[][] = [
  [{ id: 'move', label: 'Move', key: 'V', icon: MousePointer2 }],
  [{ id: 'pencil', label: 'Pencil', key: 'P', icon: Pencil }, { id: 'ink', label: 'Ink', key: 'I', icon: PenTool }, { id: 'marker', label: 'Marker', key: 'M', icon: Highlighter }, { id: 'eraser', label: 'Eraser', key: 'E', icon: Eraser }],
  [{ id: 'line', label: 'Straight line', key: 'L', icon: Slash }, { id: 'curve', label: 'Curve', key: 'C', icon: Spline }, { id: 'rect', label: 'Rectangle', key: 'R', icon: Square }, { id: 'ellipse', label: 'Ellipse', key: 'O', icon: Circle }],
  [{ id: 'text', label: 'Text', key: 'T', icon: Type }, { id: 'measure', label: 'Measurement', key: 'D', icon: Ruler }],
]
const KEYS: [string, string][] = [...TOOLS.flat().map((t): [string, string] => [t.key, t.label]), ['S', 'Mirror drawing'], ['G', 'Show or hide the guide'], ['[ and ]', 'Smaller or larger brush'], ['Ctrl Z', 'Undo'], ['Ctrl Shift Z', 'Redo'], ['Space and drag', 'Move the paper'], ['+ and −', 'Zoom'], ['0', 'Fit to screen'], ['Shift', 'Keep lines straight, shapes even'], ['Delete', 'Remove the selected item'], ['Arrow keys', 'Nudge the selected item']]
type Tab = 'brush' | 'layers' | 'details'
const TABS: { value: Tab; label: string }[] = [{ value: 'brush', label: 'Brush' }, { value: 'layers', label: 'Layers' }, { value: 'details', label: 'Details' }]

function useWide() {
  const q = useMemo(() => matchMedia('(min-width: 1024px)'), [])
  const [wide, setWide] = useState(q.matches)
  useEffect(() => { const f = () => setWide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, [q])
  return wide
}
const STATUS: Record<SaveStatus, string> = { idle: '', waiting: 'Saving', saving: 'Saving', saved: 'Saved', error: 'Not saved' }

function Editor({ doc, row, project, look }: { doc: Doc; row: SketchFull | null; project: string | null; look: string | null }) {
  const navigate = useNavigate()
  const wide = useWide()
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [details, setDetails] = useState<Details>(() => ({ title: row?.title ?? '', project_id: row?.project_id ?? project, look_id: row?.look_id ?? look, garment_type: row?.garment_type ?? '', notes: row?.notes ?? '', favourite: row?.favourite ?? false }))
  const [{ engine, saver }] = useState(() => {
    const engine = new Engine(doc)
    const saver = new Saver({ id: row?.id ?? crypto.randomUUID(), exists: Boolean(row), imagePath: row?.image_path ?? null, defaults: { project_id: project, look_id: look }, getDoc: () => engine.doc, render: engine.render, busy: () => engine.busy })
    engine.onDoc = () => saver.docChanged()
    return { engine, saver }
  })
  useEngine(engine)
  const [panel, setPanel] = useState<Tab | null>(wide ? 'brush' : null), [dialog, setDialog] = useState<'export' | 'keys' | null>(null), [exists, setExists] = useState(Boolean(row))
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), side = useRef<HTMLElement>(null)

  const change = (patch: Partial<Details>) => {
    setDetails((d) => ({ ...d, ...patch }))
    saver.detailsChanged('title' in patch ? { ...patch, title: patch.title!.trim() || 'Untitled sketch' } : patch)
  }
  // A link such as ?look= only knows the look; its collection follows once looks have loaded.
  const { rows: looks } = useLooks()
  useEffect(() => {
    const l = !row && look && !project ? looks.find((x) => x.id === look) : null
    if (l) { setDetails((d) => (d.project_id ? d : { ...d, project_id: l.project_id })); saver.preset({ project_id: l.project_id }) }
  }, [looks, look, project, row, saver])

  useEffect(() => {
    saver.onStatus = setStatus
    // The address gets the real id without the router noticing, because a route change would rebuild the page mid-stroke.
    saver.onCreated = () => { setExists(true); if (location.pathname === '/sketchbook/new') history.replaceState(history.state, '', `/sketchbook/${saver.id}`) }
    const detach = engine.attach(canvas.current!)
    const hide = () => { if (document.visibilityState === 'hidden') void saver.flush(true) }
    const leaving = () => void saver.flush(true)
    const warn = (e: BeforeUnloadEvent) => { if (saver.unsafe || engine.busy) { e.preventDefault(); void saver.flush(true) } }
    const online = () => { if (saver.dirty) void saver.flush() }
    document.addEventListener('visibilitychange', hide); addEventListener('pagehide', leaving); addEventListener('beforeunload', warn); addEventListener('online', online)
    return () => {
      document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', leaving); removeEventListener('beforeunload', warn); removeEventListener('online', online)
      saver.onStatus = () => {}; saver.onCreated = () => {}
      detach()
      void saver.flush()
    }
  }, [engine, saver])

  // The editor covers the whole window, so the menus underneath must not catch the keyboard.
  useEffect(() => {
    const hidden: Element[] = []
    for (let el = root.current as Element | null; el?.parentElement && !el.classList.contains('min-h-dvh'); el = el.parentElement) for (const s of el.parentElement.children) if (s !== el && !s.hasAttribute('inert')) { s.setAttribute('inert', ''); hidden.push(s) }
    return () => hidden.forEach((s) => s.removeAttribute('inert'))
  }, [])

  const toggleGuide = () => engine.change(engine.doc.guide ? { ...engine.doc, guideVisible: !engine.doc.guideVisible } : { ...engine.doc, guide: 'front', guideVisible: true })
  const toggleMirror = () => engine.set({ mirror: !engine.mirror })
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('textarea, select, input:not([type=range], [type=checkbox], [type=color], [type=file])'))
    const down = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], [popover][role=menu]')) return
      const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      if (ctrl && k === 's') { e.preventDefault(); void saver.flush(); return }
      if (typing(e.target)) return
      if (ctrl) {
        if (k === 'z') { e.preventDefault(); if (e.shiftKey) engine.redo(); else engine.undo() } else if (k === 'y') { e.preventDefault(); engine.redo() } else if (k === 'd' && engine.selection) { e.preventDefault(); engine.duplicateSelection() } else if (k === '0') { e.preventDefault(); engine.fit() }
        return
      }
      if (e.altKey) return
      if (k === ' ') { if (e.target instanceof HTMLButtonElement) return; e.preventDefault(); engine.hold(true); return }
      const arrow = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k]
      if (arrow && engine.selection && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); const by = e.shiftKey ? 20 : 4; engine.nudgeSelection(arrow[0] * by, arrow[1] * by); return }
      const tool = TOOLS.flat().find((t) => t.key.toLowerCase() === k)
      if (tool) engine.set({ tool: tool.id })
      else if (k === '[') engine.nudgeSize(-1)
      else if (k === ']') engine.nudgeSize(1)
      else if (k === '+' || k === '=') engine.zoomBy(1.25)
      else if (k === '-') engine.zoomBy(0.8)
      else if (k === '0') engine.fit()
      else if (k === 's') engine.set({ mirror: !engine.mirror })
      else if (k === 'g') toggleGuide()
      else if (k === '?') setDialog('keys')
      else if (k === 'escape') engine.escape()
      else if (k === 'enter' && engine.selection && !(e.target instanceof HTMLButtonElement)) engine.editSelection()
      else if ((k === 'delete' || k === 'backspace') && engine.selection) { e.preventDefault(); engine.deleteSelection() }
      else return
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') engine.hold(false) }
    const blur = () => engine.hold(false)
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur) }
  }, [engine, saver]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = details.title.trim() || 'Untitled sketch'
  const exportPng = async (o: { background: boolean; guide: boolean }) => {
    try {
      if (!(await loadPictures(engine.doc))) throw new Error('A picture in this sketch could not be loaded. Check your connection and try again.')
      downloadPng(await toPng(flatten(engine.doc, { scale: 2, ...o })), name)
      setDialog(null); toast.ok('Sketch downloaded')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'The sketch could not be downloaded.') }
  }
  const trash = async () => {
    if (!(await saver.flush())) return
    if (await trashRow('sketches', saver.id, name)) { saver.stop(); navigate('/sketchbook') }
  }

  const { tool, selection: sel, ask } = engine
  const toolButton = (t: Tool) => <IconButton key={t.id} icon={t.icon} label={wide ? `${t.label} (${t.key})` : t.label} active={tool === t.id} data-tool className={cx(tool === t.id && 'bg-transparent!')} onClick={() => engine.set({ tool: t.id })} />
  const extras = <>
    <IconButton icon={FlipHorizontal2} label={wide ? 'Mirror drawing (S)' : 'Mirror drawing'} active={engine.mirror} onClick={toggleMirror} />
    <IconButton icon={FigureIcon} label={wide ? 'Figure guide (G)' : 'Figure guide'} active={Boolean(engine.doc.guide && engine.doc.guideVisible)} onClick={toggleGuide} />
  </>
  const chosen = <Pill on="[data-tool][aria-pressed=true]" className="btn-wine -z-1 rounded-md bg-wine" />
  const closePanel = () => { fadeAway(side.current, 'item'); setPanel(null) }
  const openPanel = (t: Tab) => (panel === t ? closePanel() : setPanel(t))
  const hint = engine.bend ? 'Move to bend the curve, then press to set it' : null

  return (
    <div ref={root} onClick={(e) => { const b = (e.target as Element).closest?.('[role=toolbar] button'); if (e.detail && b instanceof HTMLElement) b.blur() /* so Space pans instead of pressing the button again */ }} className="fixed inset-0 z-40 flex flex-col bg-paper select-none [-webkit-touch-callout:none]">
      <header className="flex min-h-14 items-center gap-1 border-b border-line bg-surface px-2 sm:px-3 short:min-h-11">
        <Link to="/sketchbook" aria-label="Back to the sketchbook" title="Back to the sketchbook" className="inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-90"><ArrowLeft className="size-4.5" aria-hidden /></Link>
        <input aria-label="Sketch title" value={details.title} maxLength={200} placeholder="Untitled sketch" onChange={(e) => change({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="min-h-10 w-full max-w-sm min-w-0 flex-1 truncate rounded-md bg-transparent px-2 font-display text-lg font-bold transition-colors duration-200 placeholder:text-ink-2 hover:bg-sunk/60" />
        <p role="status" className={cx('shrink-0 px-1 text-sm', status === 'error' ? 'font-semibold text-bad' : 'text-ink-2', status !== 'error' && 'max-sm:sr-only')}><span key={STATUS[status]} className="fade-in">{STATUS[status]}</span></p>
        {status === 'error' && <Button size="sm" onClick={() => void saver.flush()}>Try again</Button>}
        <div className="ml-auto flex shrink-0 items-center">
          <IconButton icon={Undo2} label="Undo" disabled={!engine.canUndo} onClick={engine.undo} /><IconButton icon={Redo2} label="Redo" disabled={!engine.canRedo} onClick={engine.redo} />
          <div className="mx-1 hidden items-center border-x border-line px-1 md:flex"><IconButton icon={Minus} label="Zoom out" onClick={() => engine.zoomBy(0.8)} /><button type="button" title="Fit to screen" aria-label={`Zoom ${Math.round(engine.zoom * 100)}%. Fit to screen`} onClick={engine.fit} className="min-h-10 w-14 rounded-md text-sm font-semibold tabular-nums transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-95">{Math.round(engine.zoom * 100)}%</button><IconButton icon={Plus} label="Zoom in" onClick={() => engine.zoomBy(1.25)} /></div>
          {wide && <Button size="sm" icon={Download} className="mx-1" onClick={() => setDialog('export')}>Download</Button>}
          <Menu label="More" icon={Ellipsis} items={[
            { label: 'Fit to screen', icon: Maximize, onSelect: engine.fit }, !wide && { label: 'Download PNG', icon: Download, onSelect: () => setDialog('export') },
            { label: details.favourite ? 'Remove from favourites' : 'Add to favourites', icon: Heart, onSelect: () => change({ favourite: !details.favourite }) },
            wide && { label: 'Keyboard shortcuts', icon: Keyboard, onSelect: () => setDialog('keys') }, exists && { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trash() },
          ]} />
          {wide && <IconButton icon={PanelRight} label={panel ? 'Hide the side panel' : 'Show the side panel'} onClick={() => (panel ? closePanel() : setPanel('brush'))} />}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        {wide && <div role="toolbar" aria-label="Drawing tools" aria-orientation="vertical" className="relative isolate flex flex-col items-center gap-0.5 overflow-y-auto border-r border-line bg-surface p-1.5">{chosen}{TOOLS.map((g, i) => <div key={i} className={cx('flex flex-col gap-0.5', i > 0 && 'border-t border-line pt-1.5 mt-1')}>{g.map(toolButton)}</div>)}<div className="mt-1 flex flex-col gap-0.5 border-t border-line pt-1.5">{extras}</div></div>}
        <div className="marking-paper relative min-w-0 flex-1 overflow-hidden">
          <canvas ref={canvas} role="img" aria-label={`Drawing area for ${name}`} className="absolute inset-0 size-full touch-none" />
          {(sel || hint) && <div className="absolute top-3 left-1/2 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-raised p-1 shadow-float transition-[translate,scale,opacity] duration-250 ease-out starting:-translate-y-2 starting:scale-95 starting:opacity-0">
            {hint ? <><p className="px-3 text-sm font-medium">{hint}</p><Button size="sm" onClick={engine.dropBend}>Done</Button></> : sel && <>
              {(sel.item.type === 'text' || sel.item.type === 'measure') && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => engine.editSelection()}>{sel.item.type === 'text' ? 'Edit text' : 'Edit label'}</Button>}
              <IconButton icon={Copy} label="Duplicate item" onClick={() => engine.duplicateSelection()} /><IconButton icon={Trash2} label="Delete item" onClick={() => engine.deleteSelection()} /><IconButton icon={X} label="Clear selection" onClick={() => engine.escape()} />
            </>}
          </div>}
          {!wide && panel && <section ref={side} aria-label={TABS.find((t) => t.value === panel)!.label} className="absolute inset-x-0 bottom-0 flex max-h-[min(58dvh,100%)] flex-col rounded-t-2xl border-t border-line bg-surface shadow-float transition-[translate] duration-350 ease-out starting:translate-y-full">
            <div className="flex items-center justify-between py-1.5 pr-2 pl-4"><h2 className="font-display text-xl font-bold">{TABS.find((t) => t.value === panel)!.label}</h2><IconButton icon={X} label="Close panel" onClick={closePanel} /></div>
            <div key={panel} className="enter min-h-0 overflow-y-auto overscroll-contain px-4 pb-5"><PanelBody tab={panel} engine={engine} details={details} change={change} trash={exists ? () => void trash() : undefined} /></div>
          </section>}
        </div>
        {wide && panel && <aside ref={side} aria-label="Sketch settings" className="flex w-76 shrink-0 flex-col border-l border-line bg-surface transition-[translate,opacity] duration-350 ease-out starting:translate-x-12 starting:opacity-0">
          <div className="p-3 pb-0"><Segmented label="Panel" value={panel} onChange={setPanel} options={TABS} className="*:flex-1 *:justify-center" /></div>
          <div key={panel} className="enter min-h-0 flex-1 overflow-y-auto p-4"><PanelBody tab={panel} engine={engine} details={details} change={change} trash={exists ? () => void trash() : undefined} /></div>
        </aside>}
      </div>
      {!wide && <div className="border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] short:flex short:items-center">
        <div className="flex items-center gap-1.5 px-2 pt-1 short:w-76 short:shrink-0 short:pt-0">
          <button type="button" aria-label="Colour and brush" title="Colour and brush" aria-pressed={panel === 'brush'} onClick={() => openPanel('brush')} className="size-10 shrink-0 rounded-full p-1 transition-[scale] duration-200 active:scale-90"><span className={cx('block size-full rounded-full border-2 border-surface outline-2 transition-[background-color,outline-color] duration-200', panel === 'brush' ? 'outline-wine' : 'outline-line-strong')} style={{ background: engine.color }} /></button>
          {isStroke(tool) || isShape(tool) ? <SizeSlider engine={engine} bare className="flex-1" /> : <span className="flex-1" />}
          <IconButton icon={Layers} label="Layers" active={panel === 'layers'} onClick={() => openPanel('layers')} /><IconButton icon={SlidersHorizontal} label="Details" active={panel === 'details'} onClick={() => openPanel('details')} />
        </div>
        <div role="toolbar" aria-label="Drawing tools" className="edges relative isolate flex gap-0.5 overflow-x-auto px-2 pb-1 short:min-w-0 short:py-1">{chosen}{TOOLS.slice(1).flat().map(toolButton)}{TOOLS[0].map(toolButton)}{extras}</div>
      </div>}

      {ask?.kind === 'text' && <TextDialog item={ask.item} onDone={(t, s) => engine.answerText(t, s)} onClose={() => engine.set({ ask: null })} />}
      {ask?.kind === 'measure' && <MeasureDialog item={ask.item} onDone={(l) => engine.answerMeasure(l)} onClose={() => engine.set({ ask: null })} />}
      {dialog === 'export' && <ExportDialog hasGuide={Boolean(engine.doc.guide)} onExport={exportPng} onClose={() => setDialog(null)} />}
      {dialog === 'keys' && <KeysDialog keys={KEYS} onClose={() => setDialog(null)} />}
    </div>
  )
}
const FigureIcon: Icon = ({ className }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><circle cx="12" cy="4" r="2" /><path d="M8 9.2c2.6-.9 5.4-.9 8 0M8 9.2 6.5 14M16 9.2l1.5 4.8M9.6 9.5l.7 4.5-.9 8M14.4 9.5l-.7 4.5.9 8M10.3 14h3.4" /></svg>

function PanelBody({ tab, engine, details, change, trash }: { tab: Tab; engine: Engine; details: Details; change: (d: Partial<Details>) => void; trash?: () => void }) {
  if (tab === 'brush') return <BrushPanel engine={engine} projectId={details.project_id} />
  if (tab === 'layers') return <LayersPanel engine={engine} />
  return <DetailsPanel details={details} onChange={change} onTrash={trash} />
}

import { closestCenter, DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeft, ArrowRight, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LOOK_STATUS } from '@/lib/constants'
import { between, createRow, trashRow, updateRow, useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { copyFile, removeFiles } from '@/lib/images'
import { calm, letGo, push } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { Look, Project, Swatch } from '@/lib/types'
import { Button, Chip, cx, EmptyState, ErrorState, HangerIcon, Menu, Skeleton, StudioImage, type MenuItem } from '@/ui'
import { LookDialog } from './LookDialog'
import { letLeave, SETTLED, useGlideOnce } from './moving'
import { byPosition, LOOK_TONE, ofProject } from './shared'

const RAIL = 'pointer-events-none absolute inset-x-0 top-3 h-2 bg-linear-to-b from-(--rail-hi) to-(--rail-lo) shadow-[0_3px_5px_-2px_rgb(var(--shade)/0.35)]'
const WALL = 'marking-paper overflow-x-clip rounded-2xl border border-line bg-surface pt-5 pb-7 shadow-soft'
const PLACE = 'mx-auto flex w-[calc(100%-1rem)] max-w-44 flex-col items-center sm:w-[calc(100%-1.75rem)]'
const GRID = 'relative grid grid-cols-2 gap-y-9 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'

export function LineUp({ project, hung }: { project: Project; /** Looks that have already been seen arriving. */ hung: Set<string> }) {
  const { rows, loading, error, retry } = useRows('looks')
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false), [dragging, setDragging] = useState<string | null>(null), [said, setSaid] = useState('')
  const looks = ofProject(rows, project).sort(byPosition)
  // Touch needs a short hold, so a swipe over the rail still scrolls the page.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }))
  const [rail, glide] = useGlideOnce<HTMLOListElement>()
  const inHand = useRef<HTMLDivElement>(null), at = useRef(0)
  const openId = params.get('look')
  const opened = looks.find((l) => l.id === openId)
  const show = (id: string | null) => setParams((p) => { if (id) p.set('look', id); else p.delete('look'); return p }, { replace: true })

  const move = (id: string, to: number) => {
    const from = looks.findIndex((l) => l.id === id)
    if (from < 0 || to < 0 || to >= looks.length || to === from) return
    const rest = looks.filter((l) => l.id !== id), before = rest[to - 1]?.position, after = rest[to]?.position
    const position = between(before, after)
    // Equal or exhausted positions leave no room in between: number the whole line-up afresh.
    if ((before !== undefined && position <= before) || (after !== undefined && position >= after)) {
      const order = [...rest.slice(0, to), looks[from], ...rest.slice(to)]
      order.forEach((l, i) => { if (l.position !== i + 1) void updateRow('looks', l.id, { position: i + 1 }) })
    } else void updateRow('looks', id, { position })
    setSaid(`${looks[from].name} is now look ${to + 1} of ${looks.length}`)
  }
  const duplicate = async (look: Look) => {
    const image_path = look.image_path ? await copyFile(look.image_path) : null
    if (look.image_path && !image_path) return
    const i = looks.findIndex((l) => l.id === look.id), next = looks[i + 1]?.position
    const mid = between(look.position, next)
    const row = await createRow('looks', {
      project_id: look.project_id, name: `${look.name} copy`, garment_type: look.garment_type, description: look.description, fabric: look.fabric, construction: look.construction,
      status: look.status, measurements: look.measurements, image_path, position: next !== undefined && mid > look.position && mid < next ? mid : Math.max(...looks.map((l) => l.position)) + 1,
    })
    if (row) toast.ok('Look duplicated', { label: 'Open', run: () => show(row.id) })
    else void removeFiles([image_path])
  }
  const trash = async (look: Look) => { if (openId === look.id) show(null); glide(); letLeave(look.id); await trashRow('looks', look.id, look.name) }

  if (loading) return <div className={WALL} aria-busy="true"><div className={GRID}>{[0, 1, 2, 3].map((i) => <div key={i} className="relative"><span aria-hidden className={cx(RAIL, i === 3 && 'w-[100vw]')} /><div className={PLACE}><HangerIcon className="relative w-16 text-line-strong" /><Skeleton className="garment -mt-2.5 aspect-[3/4] w-full" /></div></div>)}</div></div>
  if (error && !looks.length) return <ErrorState message={error} retry={retry} />
  const held = looks.find((l) => l.id === dragging)
  const finished = looks.filter((l) => l.status === 'finished').length
  const add = <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add look</Button>
  return (
    <section aria-label="Line-up">
      {!looks.length ? <EmptyState icon={HangerIcon} title="The rail is empty" action={add}>Add each outfit as a look. You can hang them in running order, then print the tech pack from here.</EmptyState> : (<>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="text-ink-2">{plural(looks.length, 'look')}, {finished === looks.length ? 'all finished' : finished ? `${finished} finished` : 'none finished yet'}.{looks.length > 1 && <span className="hidden sm:inline"> Drag to change the running order.</span>}</p>{add}</div>
        <div className={WALL}>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => { at.current = 0; setDragging(String(e.active.id)) }}
            onDragMove={(e) => { const by = e.delta.x - at.current; at.current = e.delta.x; if (by && inHand.current) push(inHand.current, Math.max(-0.4, Math.min(0.4, -by / 50))) }} onDragCancel={() => setDragging(null)}
            onDragEnd={(e: DragEndEvent) => { setDragging(null); if (e.over) move(String(e.active.id), looks.findIndex((l) => l.id === e.over!.id)) }}>
            <SortableContext items={looks.map((l) => l.id)} strategy={rectSortingStrategy}>
              <ol ref={rail} className={GRID}>
                {looks.map((l, i) => (
                  <Hanging key={l.id} look={l} number={i + 1} palette={project.palette ?? []} hung={hung} onOpen={() => show(l.id)} items={[
                    { label: 'Open look', icon: Pencil, onSelect: () => show(l.id) },
                    { label: 'Move earlier', icon: ArrowLeft, disabled: i === 0, onSelect: () => { glide(); move(l.id, i - 1) } },
                    { label: 'Move later', icon: ArrowRight, disabled: i === looks.length - 1, onSelect: () => { glide(); move(l.id, i + 1) } },
                    { label: 'Duplicate', icon: Copy, onSelect: () => void duplicate(l) },
                    { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trash(l) },
                  ]} />
                ))}
                <li className="relative">
                  <span aria-hidden className={cx(RAIL, 'w-[100vw]')} />
                  <button type="button" data-flip="new" onClick={() => setAdding(true)} className={cx(PLACE, 'sway-host group relative rounded-md pb-2 text-ink-2 transition-colors duration-200 hover:text-accent')}>
                    <HangerIcon sway={14} className="relative z-10 w-16" />
                    <span className="mt-4 inline-flex items-center gap-1.5 font-semibold"><Plus className="size-4 transition-[rotate] duration-500 ease-spring group-hover:rotate-90" aria-hidden />Add a look</span>
                  </button>
                </li>
              </ol>
            </SortableContext>
            <DragOverlay dropAnimation={calm() ? null : undefined}>{held && <div ref={inHand} data-sway="10" className={cx(PLACE, SETTLED, 'sway scale-103 cursor-grabbing transition-[scale] duration-200 ease-out starting:scale-100')}><Garment look={held} palette={project.palette ?? []} /></div>}</DragOverlay>
          </DndContext>
        </div>
      </>)}
      <p className="sr-only" role="status">{said}</p>
      {(adding || opened) && <LookDialog key={opened?.id ?? 'new'} project={project} look={adding ? null : opened!} nextPosition={looks.length ? looks[looks.length - 1].position + 1 : 1}
        onClose={() => { setAdding(false); show(null) }} onDuplicate={opened && (() => { show(null); void duplicate(opened) })} onTrash={opened && (() => void trash(opened))} />}
    </section>
  )
}

function Hanging({ look, number, palette, hung, items, onOpen }: { look: Look; number: number; palette: Swatch[]; hung: Set<string>; items: MenuItem[]; onOpen: () => void }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: look.id })
  const cloth = useRef<HTMLSpanElement>(null), [arriving, setArriving] = useState(() => !hung.has(look.id))
  const wait = Math.min(number - 1, 8) * 60
  useEffect(() => {
    if (!arriving) return
    hung.add(look.id)
    const swing = setTimeout(() => { if (cloth.current) letGo(cloth.current, -6) }, 60 + wait), done = setTimeout(() => setArriving(false), 1800)
    return () => { clearTimeout(swing); clearTimeout(done) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Hung back up after a drag, it swings to rest.
  useEffect(() => { const el = cloth.current; if (isDragging && el) return () => push(el, 0.7) }, [isDragging])
  return (
    <li className="relative min-w-0">
      <span aria-hidden className={RAIL} />
      <div ref={setNodeRef} data-flip={look.id} {...listeners} style={{ transform: CSS.Translate.toString(transform), transition }} className={cx('relative px-2 select-none sm:px-3.5', isDragging && 'opacity-30')}><div className={arriving ? 'hang-in' : SETTLED} style={arriving ? { animationDelay: `${wait}ms` } : undefined}>
        <button type="button" onClick={onOpen} aria-label={`Open look ${number}: ${look.name}`} className="sway-host mx-auto block w-full max-w-44 cursor-grab rounded-md [-webkit-touch-callout:none]"><span ref={cloth} className="sway flex flex-col items-center"><Garment look={look} palette={palette} /></span></button>
        <div className="mx-auto mt-3 flex max-w-44 items-start gap-1">
          <div className="min-w-0 flex-1"><h3 className="line-clamp-2 leading-snug font-semibold break-words"><span className="font-display text-lg text-accent tabular-nums">{number}</span> {look.name}</h3><Chip tone={LOOK_TONE[look.status]} className="mt-1.5">{LOOK_STATUS[look.status]}</Chip></div>
          <Menu className="-mt-1.5 -mr-2" label={`Options for ${look.name}`} items={items} />
        </div>
      </div></div>
    </li>
  )
}

/** The look as it hangs: its picture, or the collection's colours until there is one. */
function Garment({ look, palette }: { look: Look; palette: Swatch[] }) {
  return (<>
    <HangerIcon className="relative z-10 w-16 text-ink" />
    <span className="-mt-2.5 block w-full [filter:drop-shadow(0_1px_1px_rgb(var(--shade)/0.4))_drop-shadow(0_9px_9px_rgb(var(--shade)/0.16))]"><span className="garment drape block aspect-[3/4] w-full">
      {look.image_path ? <StudioImage path={look.image_path} alt="" className="absolute inset-0 size-full" /> : <span className="flex size-full bg-blush">{palette.slice(0, 5).map((c, i) => <span key={i} className="h-full" style={{ background: c.hex, flex: [4, 2, 1, 1, 1][i] }} />)}</span>}
    </span></span>
  </>)
}

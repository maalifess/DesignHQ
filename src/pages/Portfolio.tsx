import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeft, ArrowRight, Copy, ExternalLink, Eye, EyeOff, GripVertical, ImageOff, PencilLine, Plus, Shirt, Star, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { between, destroyRow, updateRow, useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { removeFiles } from '@/lib/images'
import { useStagger } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import { toast } from '@/lib/toast'
import type { PortfolioPiece, Project } from '@/lib/types'
import { Button, Chip, confirm, cx, Dialog, EmptyState, ErrorState, HangerIcon, Menu, PageHeader, SearchInput, Skeleton, StudioImage, Switch } from '@/ui'
import { pageUrl } from './portfolio/links'
import { PageDetails } from './portfolio/PageDetails'
import { orderSpeech, PieceEditor, useOrderSensors } from './portfolio/PieceEditor'
import { PublicImage } from './portfolio/PublicImage'

type Editing = { piece?: PortfolioPiece; projectId?: string | null }
export default function Portfolio() {
  useTitle('Portfolio')
  const { rows, loading, error, retry } = useRows('portfolio_pieces')
  const projects = useRows('projects')
  const [editing, setEditing] = useState<Editing | null>(null), [choosing, setChoosing] = useState(false)
  useNewParam((projectId) => setEditing({ projectId }))
  const pieces = useMemo(() => [...rows].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)), [rows])
  const sensors = useOrderSensors(), stagger = useStagger(!loading)

  const move = async (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || to >= pieces.length) return
    const next = arrayMove(pieces, from, to), i = to
    await updateRow('portfolio_pieces', pieces[from].id, { position: between(next[i - 1]?.position, next[i + 1]?.position) })
  }
  const end = ({ active, over }: DragEndEvent) => { if (over) void move(pieces.findIndex((p) => p.id === active.id), pieces.findIndex((p) => p.id === over.id)) }
  const remove = async (p: PortfolioPiece) => {
    if (!(await confirm({ title: `Delete “${p.title}”?`, body: `This removes the piece and its ${plural(p.images.length, 'public picture')} for good. The collection and your original pictures are not touched.`, action: 'Delete piece' }))) return
    // Pictures first: once the piece is gone, nothing would remember which public files were left behind.
    if (!(await removeFiles(p.images.map((i) => i.path), 'portfolio'))) { toast.error('Its public pictures could not be removed, so the piece was kept. Try again.'); return }
    if (await destroyRow('portfolio_pieces', p.id)) toast.ok('Piece deleted')
  }
  const toggle = async (p: PortfolioPiece) => { if (await updateRow('portfolio_pieces', p.id, { visible: !p.visible })) toast.ok(p.visible ? 'Hidden from your page' : 'Shown on your page') }
  const add = <><Button icon={Shirt} onClick={() => setChoosing(true)}>From a collection</Button><Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add piece</Button></>

  return (<>
    <PageHeader title="Portfolio" description="Your best finished work, on a page you can send to people." actions={pieces.length > 0 && add} />
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <section aria-label="Pieces" className="order-2 min-w-0 lg:order-1">
        {error ? <ErrorState message={error} retry={retry} /> : loading ? <div className="grid grid-cols-2 gap-5 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-[3/4] rounded-2xl" />)}</div>
          : !pieces.length ? <EmptyState icon={HangerIcon} title="Nothing on show yet" action={add}>Start with one piece you are proud of. A collection brings its title, description and pictures with it.</EmptyState>
            : <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end} accessibility={orderSpeech(new Map(pieces.map((p) => [p.id, p.title])))}><SortableContext items={pieces.map((p) => p.id)} strategy={rectSortingStrategy}>
              <ol className={cx('grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 md:grid-cols-3', stagger)}>{pieces.map((p, i) => <Tile key={p.id} piece={p} index={i} count={pieces.length} edit={() => setEditing({ piece: p })} move={(to) => void move(i, to)} toggle={() => void toggle(p)} remove={() => void remove(p)} />)}</ol>
            </SortableContext></DndContext>}
      </section>
      <PagePanel shown={pieces.filter((p) => p.visible).length} hidden={pieces.filter((p) => !p.visible).length} />
    </div>
    {choosing && <ChooseCollection onClose={() => setChoosing(false)} choose={(p) => { setChoosing(false); setEditing({ projectId: p.id }) }} />}
    {editing && !projects.loading && !loading && <PieceEditor key={editing.piece?.id ?? 'new'} piece={editing.piece} project={projects.rows.find((p) => p.id === editing.projectId)} position={(pieces.at(-1)?.position ?? 0) + 1} onClose={() => setEditing(null)} />}
  </>)
}

function Tile({ piece: p, index, count, edit, move, toggle, remove }: { piece: PortfolioPiece; index: number; count: number; edit: () => void; move: (to: number) => void; toggle: () => void; remove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: p.id })
  const cover = p.images[0]
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cx('min-w-0', isDragging && 'relative z-10')}>
      {/* Hidden pieces step back from the rest; a carried one tips a little. The sortable item itself never animates. */}
      <div className={cx('transition-[scale,rotate] duration-400 ease-out', isDragging ? 'scale-103 rotate-[1.6deg]' : !p.visible && 'scale-93')}>
        <button type="button" onClick={edit} aria-label={`Edit ${p.title}`} className={cx('lift group block aspect-[3/4] w-full overflow-hidden rounded-2xl bg-sunk', isDragging && 'shadow-float')}>
          {cover ? <PublicImage path={cover.path} alt="" className={cx('size-full object-cover transition-[scale,opacity,filter] duration-500 ease-out group-hover:scale-103', !p.visible && 'opacity-45 saturate-50')} /> : <span className="flex size-full flex-col items-center justify-center gap-2 px-3 text-center text-sm text-ink-2"><ImageOff className="size-6" aria-hidden />Add a picture</span>}
        </button>
      </div>
      <div className="mt-2.5 flex items-start gap-1">
        <div className="min-w-0 flex-1 pt-1"><h2 className="font-display text-lg leading-tight font-bold break-words">{p.title}</h2><p className="mt-0.5 text-sm text-ink-2">{[p.year, plural(p.images.length, 'picture')].filter(Boolean).join(', ')}</p>{!p.visible && <Chip className="pop-in mt-1.5 origin-left">Hidden</Chip>}</div>
        <div className="-mr-2 flex shrink-0 flex-col sm:flex-row"><button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Reorder ${p.title}`} title="Drag to reorder" className="inline-flex size-10 cursor-grab touch-none items-center justify-center rounded-md transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-90 active:cursor-grabbing"><GripVertical className="size-4.5" aria-hidden /></button>
          <Menu label={`More for ${p.title}`} items={[{ label: 'Edit', icon: PencilLine, onSelect: edit }, index > 0 && { label: 'Move to first', icon: Star, onSelect: () => move(0) }, index > 0 && { label: 'Move earlier', icon: ArrowLeft, onSelect: () => move(index - 1) }, index < count - 1 && { label: 'Move later', icon: ArrowRight, onSelect: () => move(index + 1) }, { label: p.visible ? 'Hide from page' : 'Show on page', icon: p.visible ? EyeOff : Eye, onSelect: toggle }, { label: 'Delete', icon: Trash2, danger: true, onSelect: remove }]} /></div>
      </div>
    </li>
  )
}

function PagePanel({ shown, hidden }: { shown: number; hidden: number }) {
  const { profile, save } = useProfile()
  const [details, setDetails] = useState<'edit' | 'publish' | null>(null)
  if (!profile) return <Skeleton className="order-1 h-56 rounded-2xl lg:order-2" />
  const slug = profile.portfolio_slug, live = profile.portfolio_published && Boolean(slug)
  const publish = async (on: boolean) => {
    if (on && (slug?.length ?? 0) < 3) { setDetails('publish'); return }
    if (await save({ portfolio_published: on })) toast.ok(on ? 'Page published' : 'Page taken down')
  }
  const copy = async () => { try { await navigator.clipboard.writeText(pageUrl(slug!)); toast.ok('Link copied') } catch { toast.error('The link could not be copied. Select it and copy it yourself.') } }
  return (
    <aside aria-label="Your page" className="enter order-1 rounded-2xl border border-line bg-surface p-5 shadow-soft lg:sticky lg:top-22 lg:order-2">
      <Switch checked={live} onChange={(v) => void publish(v)} label="Publish your page" hint="When this is on, anyone with the link can see it." />
      <div className="mt-4 border-t border-line pt-4">
        <div key={String(live)} className="enter">{live ? <><p className="flex items-center gap-2 font-semibold text-good"><Eye className="pop-in size-4" aria-hidden />Your page is public</p><p className="mt-1 text-sm break-all text-ink-2 select-all">{pageUrl(slug!)}</p></> : <p className="flex items-center gap-2 font-semibold"><EyeOff className="pop-in size-4" aria-hidden />Only you can see it</p>}</div>
        <p className="mt-1 text-sm text-ink-2">{plural(shown, 'piece')} on the page{hidden ? `, ${hidden} hidden` : ''}</p>
        {live && !shown && <p className="enter mt-2 rounded-lg bg-tape-soft px-3 py-2 text-sm text-tape-ink">Visitors see an empty page until you show at least one piece.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {live && <Button size="sm" variant="primary" icon={Copy} className="pop-in" onClick={() => void copy()}>Copy link</Button>}
          <a href={live ? `/p/${slug}` : `/p/${slug || 'preview'}?preview=1`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line-strong/70 px-3 text-sm font-semibold shadow-[inset_0_1px_0_var(--rim)] transition-[background-color,border-color,scale] duration-200 hover:border-line-strong hover:bg-sunk/60 active:scale-97"><ExternalLink className="size-4" aria-hidden />{live ? 'View page' : 'Preview page'}</a>
          <Button size="sm" icon={PencilLine} onClick={() => setDetails('edit')}>Page details</Button>
        </div>
      </div>
      <details className="mt-4 border-t border-line pt-3 text-sm text-ink-2 [interpolate-size:allow-keywords] details-content:h-0 details-content:overflow-clip details-content:opacity-0 details-content:transition-[height,opacity,content-visibility] details-content:transition-discrete details-content:duration-300 details-content:ease-out open:details-content:h-auto open:details-content:opacity-100"><summary className="tap min-h-8 font-semibold text-ink transition-colors duration-200 hover:text-accent">What happens when I turn it off?</summary><p className="mt-1">The page closes straight away. Each picture in a piece also has its own web address, and anyone who saved that address can still open that picture until you remove it or delete the piece.</p></details>
      {details && <PageDetails profile={profile} save={save} publish={details === 'publish'} onClose={() => setDetails(null)} />}
    </aside>
  )
}

function ChooseCollection({ onClose, choose }: { onClose: () => void; choose: (p: Project) => void }) {
  const { rows, loading, error, retry } = useRows('projects')
  const [q, setQ] = useState(''), stagger = useStagger(!loading)
  // Finished work first: that is what usually belongs here.
  const list = useMemo(() => rows.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.stage_num - a.stage_num || a.title.localeCompare(b.title)), [rows, q])
  return (
    <Dialog open onClose={onClose} title="Choose a collection" size="md">
      {error ? <ErrorState message={error} retry={retry} /> : loading ? <Skeleton className="h-40" /> : !rows.length ? <p className="text-ink-2">You have no collections yet. Add a piece by hand instead.</p> : <>
        {rows.length > 5 && <SearchInput value={q} onChange={setQ} label="Search collections" className="mb-3" />}
        {!list.length && <p className="py-6 text-center text-ink-2">No collection matches “{q}”.</p>}
        <ul className={cx('space-y-1', stagger)}>{list.map((p) => <li key={p.id}><button type="button" onClick={() => choose(p)} className="sway-host flex w-full items-center gap-4 rounded-lg p-2 text-left transition-[background-color,scale] duration-200 hover:bg-sunk active:scale-99">{p.cover_path ? <StudioImage path={p.cover_path} alt="" className="h-16 w-12 shrink-0 rounded" /> : <span className="flex h-16 w-12 shrink-0 items-center justify-center rounded bg-sunk"><HangerIcon sway={12} className="w-7 text-accent" /></span>}<span className="min-w-0"><span className="block font-display text-lg leading-tight font-bold break-words">{p.title}</span><span className="text-sm text-ink-2">{p.stage_num >= 9 ? 'Finished' : `Stage ${p.stage_num} of 9`}</span></span></button></li>)}</ul>
      </>}
    </Dialog>
  )
}

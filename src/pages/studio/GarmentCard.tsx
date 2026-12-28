import { Plus } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { isFinished, stageName } from '@/lib/constants'
import { useHangIn } from '@/lib/motion'
import type { Project, Swatch } from '@/lib/types'
import { Chip, cx, DueChip, HangerIcon, StudioImage, TapeMeasure } from '@/ui'

/** The steel rail. Put it in a `relative` box; a GarmentCard starting at the top of that box hangs from it. */
export const Rail = ({ className }: { className?: string }) => <div aria-hidden className={cx('pointer-events-none absolute inset-x-0 top-4 h-2.5 bg-linear-to-b from-[var(--rail-hi)] to-[var(--rail-lo)] shadow-[0_3px_5px_-2px_rgb(var(--shade)/0.35)]', className)} />

const SHADOW = '[filter:drop-shadow(0_1px_1px_rgb(var(--shade)/0.4))_drop-shadow(0_9px_9px_rgb(var(--shade)/0.16))]'
const LENGTHS = [100, 91, 96, 87], STRIPES = [5, 2, 3, 1, 2, 1]
// Each collection keeps its own length, so the rail looks like clothes and not a chart.
const lengthOf = (id: string) => LENGTHS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % LENGTHS.length]

/** The cloth itself: the cover picture, or stripes of the palette, or plain cloth with a centre seam. */
export function Garment({ cover, palette, className, style }: { cover: string | null; palette: Swatch[]; className?: string; style?: CSSProperties }) {
  return (
    <div className={cx('garment drape flex w-full bg-blush', className)} style={style}>
      {cover ? <StudioImage path={cover} alt="" className="size-full" />
        : palette.length ? palette.slice(0, 8).map((c, i) => <span key={i} className="h-full" style={{ background: c.hex, flex: STRIPES[i % STRIPES.length] }} />)
          : <span className="mx-auto h-full border-l-2 border-dashed border-accent/45" />}
    </div>
  )
}
const Hanger = ({ className }: { className?: string }) => <HangerIcon className={cx('mx-auto mt-0.5 w-20', className)} />

/** One collection hanging on the rail, with its name, due date and stage underneath. */
export function GarmentCard({ project: p, menu, className, order = 0 }: { project: Project; menu?: ReactNode; className?: string; /** Its place on the rail, so each arrives just after the one before. */ order?: number }) {
  const cloth = useHangIn<HTMLDivElement>(order)
  const to = `/collections/${p.id}`, stage = Math.min(Math.max(p.stage_num || 1, 1), 9), done = isFinished(p)
  return (
    <article className={cx('hang-in relative min-w-0', className)} style={{ animationDelay: `${Math.min(order, 8) * 60}ms` }}>
      <Link to={to} tabIndex={-1} aria-hidden className="block">
        <div ref={cloth} className="sway"><Hanger className="text-ink-2" /><div className="-mt-7 aspect-[5/7]"><div className={SHADOW} style={{ height: `${lengthOf(p.id)}%` }}><Garment cover={p.cover_path} palette={p.palette ?? []} className="h-full" /></div></div></div>
      </Link>
      <div className="mt-3 flex min-h-13 items-start gap-1">
        <h3 className="min-w-0 flex-1 font-display text-lg leading-snug font-bold"><Link to={to} title={p.title} className="tap block hover:underline"><span className="line-clamp-3 break-words sm:line-clamp-2">{p.title}</span></Link></h3>
        {menu && <div className="-mt-1.5 -mr-2">{menu}</div>}
      </div>
      <div className="mt-1.5 flex min-h-6 items-center gap-1.5">
        {p.archived_at ? <Chip>Archived</Chip> : p.due_on ? <DueChip day={p.due_on} done={done} /> : <span className="text-sm text-ink-2">No due date</span>}
      </div>
      <div className="mt-2.5"><TapeMeasure compact stage={stage} /><p aria-hidden className="mt-1 truncate text-sm text-ink-2">{stageName(stage)}</p></div>
    </article>
  )
}

/** An empty hanger with the next garment chalked out below it. */
export function NewGarment({ onClick, label = 'New collection', className, order = 0 }: { onClick: () => void; label?: string; className?: string; order?: number }) {
  const cloth = useHangIn<HTMLSpanElement>(order)
  return (
    <button type="button" onClick={onClick} style={{ animationDelay: `${Math.min(order, 8) * 60}ms` }} className={cx('hang-in group relative block w-full min-w-0 self-start rounded-lg text-chalk', className)}>
      <span ref={cloth} className="sway block"><Hanger className="text-ink-2" />
        <span className="relative -mt-7 block aspect-[5/7]">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden><polygon points="39,0 61,0 66,3.5 100,13 100,100 0,100 0,13 34,3.5" vectorEffect="non-scaling-stroke" strokeDasharray="7 6" className="fill-surface stroke-current stroke-2 transition-colors duration-300 group-hover:fill-chalk-soft" /></svg>
          <span className="absolute inset-x-2 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5 text-center font-semibold"><Plus className="size-6 transition-transform duration-500 ease-spring group-hover:rotate-90" aria-hidden />{label}</span>
        </span>
      </span>
    </button>
  )
}
export const BareHanger = () => <Hanger className="text-line-strong" />

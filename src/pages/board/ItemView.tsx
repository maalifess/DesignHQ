// How each kind of thing on a board looks, in the editor and in miniature.
import { memo, useEffect, useRef, type CSSProperties } from 'react'
import { useImageUrl } from '@/lib/images'
import type { BoardItem } from '@/lib/types'
import { cx, StudioImage } from '@/ui'
import { around, byOrder, clamp, HEAD, headSize, NOTE } from './model'

const KIND = { image: 'Picture', note: 'Note', colour: 'Colour', text: 'Heading' } as const
export const describe = (i: BoardItem) => `${KIND[i.type]}${i.type === 'colour' ? ` ${i.name || i.hex}` : i.text ? `: ${i.text.slice(0, 60)}` : ''}`

/** Shows the small version first and swaps in the sharp one once it is drawn large. */
function Picture({ path, sharp }: { path: string; sharp: boolean }) {
  const once = useRef(sharp); once.current ||= sharp
  const thumb = useImageUrl(path, 'thumb'), full = useImageUrl(once.current ? path : null, 'full')
  const url = full || thumb
  if (!url) return <StudioImage path={path} alt="" className="size-full" />
  return <img src={url} alt="" draggable={false} decoding="async" className="fade-in pointer-events-none size-full object-cover" />
}
const noteStyle: CSSProperties = { fontSize: NOTE.size, lineHeight: `${NOTE.line}px`, padding: NOTE.pad }

interface Props { item: BoardItem; selected: boolean; editing: boolean; carried: boolean; sharp: boolean; onFocus: (id: string) => void; onText: (id: string, text: string) => void; onDone: () => void }
export const ItemView = memo(function ItemView({ item: i, selected, editing, carried, sharp, onFocus, onText, onDone }: Props) {
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (editing) { const a = area.current; a?.focus({ preventScroll: true }); a?.select() } }, [editing])
  const words = editing && <textarea ref={area} value={i.text ?? ''} aria-label={i.type === 'note' ? 'Note text' : 'Heading text'} onChange={(e) => onText(i.id, e.target.value)} onBlur={onDone}
    onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); onDone() } }}
    className={cx('absolute inset-0 resize-none overflow-hidden bg-transparent text-inherit outline-none select-text', i.type === 'text' ? 'w-[calc(100%+4em)] font-display font-bold whitespace-pre' : 'size-full')}
    style={i.type === 'note' ? noteStyle : { fontSize: headSize(i), lineHeight: HEAD.line }} />
  return (
    <div data-item={i.id} data-kind={i.type} data-selected={selected || undefined} role="group" tabIndex={0} aria-label={`${describe(i)}${selected ? ', selected' : ''}`}
      onFocus={(e) => { if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible')) onFocus(i.id) }}
      className={cx('absolute top-0 left-0 cursor-grab touch-none outline-none', !editing && 'select-none')}
      style={{ width: i.w, height: i.h, transform: `translate(${i.x}px, ${i.y}px) rotate(${i.rotation}deg)`, zIndex: Math.round(i.z), '--n': clamp(Math.round(i.z), 0, 14) } as CSSProperties}>
      {/* Only this inner sheet ever animates, so where an item is stays exact. */}
      <div className={cx('relative size-full transition-[opacity,scale,box-shadow] duration-350 ease-out group-data-opening/board:delay-[calc(var(--n)*28ms)] starting:scale-108 starting:opacity-0', i.type !== 'text' && 'overflow-hidden rounded-xs', i.type !== 'text' && (carried ? 'shadow-float' : 'shadow-lift'), i.type === 'image' && 'bg-sunk', i.type === 'note' && 'bg-tape-soft text-tape-ink')}>
      {i.type === 'image' && <Picture path={i.path!} sharp={sharp} />}
      {i.type === 'note' && (words || <p className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={noteStyle}>{i.text || <span className="opacity-60">Empty note</span>}</p>)}
      {i.type === 'text' && (words || <p className="font-display font-bold whitespace-pre" style={{ fontSize: headSize(i), lineHeight: HEAD.line }}>{i.text}</p>)}
      {i.type === 'colour' && <div className="flex size-full flex-col" style={{ background: i.hex }}><div className="mt-auto flex max-h-[42%] min-h-0 flex-col justify-center overflow-hidden bg-white px-2 py-1 leading-tight text-[#2a1019]" style={{ height: 46 }}><span className="truncate text-[13px] font-semibold">{i.name || i.hex}</span>{i.name && <span className="truncate text-xs text-[#67525c]">{i.hex?.toUpperCase()}</span>}</div></div>}
      </div>
    </div>
  )
})

/** How far each piece stirs when the pointer reaches the board: turn, across, down. */
const STIR = [[-2.6, -3, -2], [2.2, 3, -3], [-1.8, 2, 3], [3, -2, 2]]
/** A whole board drawn small, exactly as it is laid out. Inside a `group`, its pictures shuffle a little on hover. */
export const Miniature = memo(function Miniature({ items, ratio = 4 / 3 }: { items: BoardItem[]; ratio?: number }) {
  const box = around(items)
  if (!box) return null
  const wide = box.w / box.h > ratio, u = 100 / box.w
  return (
    <div aria-hidden className="flex size-full items-center justify-center p-[5%]">
      <div className={cx('relative', wide ? 'w-full' : 'h-full')} style={{ aspectRatio: `${box.w} / ${box.h}`, containerType: 'size' }}>
        {byOrder(items).map((i, n) => { const [turn, x, y] = STIR[n % 4].map((v) => (i.type === 'image' ? v : v / 2)); return (
          <div key={i.id} data-mini={i.type} className={cx('absolute rotate-(--r) transition-[rotate,translate] duration-500 ease-spring group-hover:[translate:var(--stir)] group-hover:rotate-(--r2)', i.type !== 'text' && 'overflow-hidden rounded-[1px] shadow-[0_1px_2px_rgb(var(--shade)/0.18)]', i.type === 'note' && 'bg-tape-soft text-tape-ink')}
            style={{ left: `${(i.x - box.x) * u}%`, top: `${((i.y - box.y) / box.h) * 100}%`, width: `${i.w * u}%`, height: `${(i.h / box.h) * 100}%`, '--r': `${i.rotation}deg`, '--r2': `${i.rotation + turn}deg`, '--stir': `${x}% ${y}%`, background: i.type === 'colour' ? i.hex : undefined } as CSSProperties}>
            {i.type === 'image' && <StudioImage path={i.path} alt="" className="size-full" />}
            {i.type === 'colour' && <div className="absolute inset-x-0 bottom-0 max-h-[42%] bg-white" style={{ height: `${46 * u}cqw` }} />}
            {i.type === 'note' && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ fontSize: `${NOTE.size * u}cqw`, lineHeight: NOTE.line / NOTE.size, padding: `${NOTE.pad * u}cqw` }}>{i.text}</p>}
            {i.type === 'text' && <p className="font-display font-bold whitespace-pre" style={{ fontSize: `${headSize(i) * u}cqw`, lineHeight: HEAD.line }}>{i.text}</p>}
          </div>) })}
      </div>
    </div>
  )
})

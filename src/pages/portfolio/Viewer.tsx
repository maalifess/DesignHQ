import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { publicUrl } from '@/lib/images'
import { calm, fadeAway } from '@/lib/motion'
import { cx, HangerIcon } from '@/ui'
import { PublicImage } from './PublicImage'

export interface ViewerPicture { path: string; alt: string; title: string }
const BTN = 'inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white/12 text-white transition-[background-color,scale,opacity] duration-200 hover:bg-white/25 active:scale-90 focus-visible:outline-white disabled:opacity-30'
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)', REST = { opacity: 1, translate: '0 0', scale: '1' }

/** Where the same picture sits on the page behind, if it is on screen. */
function onPage(path: string): DOMRect | null {
  const b = document.querySelector(`[data-shot="${CSS.escape(path)}"]`)?.getBoundingClientRect()
  return b?.width && b.bottom > 0 && b.top < innerHeight ? b : null
}
/** Moves and shrinks a picture so it lies over the one on the page. */
const over = (own: DOMRect, to: DOMRect) => ({ opacity: 1, translate: `${to.left + to.width / 2 - own.left - own.width / 2}px ${to.top + to.height / 2 - own.top - own.height / 2}px`, scale: String(Math.max(to.width / own.width, to.height / own.height)) })

/** Full-screen pictures: arrow keys, Home and End, Escape, buttons, or swipe. */
export function Viewer({ pictures, index, onIndex, onClose }: { pictures: ViewerPicture[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), frame = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null), way = useRef(0), closing = useRef(false)
  const [ready, setReady] = useState(-1)
  const now = pictures[index], picture = () => frame.current?.querySelector('img')
  useLayoutEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => { if (d?.open) d.close() } }, [])
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; return () => { document.documentElement.style.overflow = '' } }, [])
  useEffect(() => { for (const i of [index + 1, index - 1]) if (pictures[i]) new Image().src = publicUrl(pictures[i].path) }, [index, pictures])
  if (!now) return null

  /** Once a picture has its size: the first opens out from the page, later ones come in from the side being moved to. */
  const arrive = () => {
    setReady(index)
    const el = picture()
    if (!el || calm()) return
    const from = way.current ? null : onPage(now.path)
    el.animate([from ? over(el.getBoundingClientRect(), from) : { opacity: 0, translate: `${way.current * 80}px 0`, scale: way.current ? '1' : '0.95' }, REST], { duration: from ? 420 : 340, easing: OUT })
  }
  const go = (i: number) => {
    if (i < 0 || i >= pictures.length || i === index || closing.current) return
    way.current = i > index ? 1 : -1
    const el = picture(), stage = frame.current?.parentElement
    if (el && stage && ready === index && !calm()) {
      stage.querySelectorAll('[data-gone]').forEach((n) => n.remove())
      const b = el.getBoundingClientRect(), copy = el.cloneNode() as HTMLImageElement
      copy.alt = ''; copy.dataset.gone = ''
      copy.style.cssText = `position:fixed;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;max-width:none;max-height:none;pointer-events:none`
      stage.append(copy)
      copy.animate([REST, { opacity: 0, translate: `${way.current * -110}px 0`, scale: '0.97' }], { duration: 240, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => copy.remove()
    }
    onIndex(i)
  }
  /** The picture goes back to its place on the page when that is on screen; otherwise everything fades. */
  const close = () => {
    if (closing.current) return
    const d = ref.current, el = picture(), to = onPage(now.path)
    if (!d || !el || !to || ready !== index || calm()) { fadeAway(d, 'item'); onClose(); return }
    closing.current = true
    const rest = { duration: 280, fill: 'forwards' } as const
    d.querySelectorAll('[data-chrome]').forEach((n) => n.animate({ opacity: 0 }, { ...rest, duration: 140 }))
    el.animate(over(el.getBoundingClientRect(), to), { ...rest, easing: OUT })
    d.animate({ backgroundColor: 'transparent' }, { ...rest, easing: 'ease-in' }).onfinish = onClose
  }
  /** A finger drags the picture along; letting go early puts it back. */
  const put = (x: number) => { if (frame.current) frame.current.style.translate = x ? `${x}px` : '' }
  const settle = () => {
    start.current = null
    const el = frame.current, at = el?.style.translate
    if (!el || !at) return
    put(0)
    if (!calm()) el.animate([{ translate: at }, { translate: '0 0' }], { duration: 280, easing: OUT })
  }
  const drag = (e: PointerEvent) => {
    const s = start.current
    if (!s || !e.isPrimary) return
    const dx = e.clientX - s.x
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - s.y)) put(pictures[index + (dx < 0 ? 1 : -1)] ? dx : dx * 0.25)
  }
  return (
    <dialog ref={ref} aria-label="Pictures" onCancel={(e) => { e.preventDefault(); close() }}
      onKeyDown={(e) => {
        const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: pictures.length - 1 }[e.key]
        if (to !== undefined) { e.preventDefault(); go(to) }
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[#14060b] p-0 text-white transition-[background-color] duration-300 ease-out animate-none! starting:bg-[#14060b]/0 backdrop:bg-transparent! backdrop:[backdrop-filter:none]!">
      <div className="flex h-full flex-col">
        <div data-chrome className="fade-in flex items-center justify-between gap-4 p-3 sm:px-5"><p className="font-display text-lg tabular-nums">{index + 1} of {pictures.length}</p><button type="button" autoFocus onClick={close} aria-label="Close pictures" className={BTN}><X className="size-5" aria-hidden /></button></div>
        <div className="flex min-h-0 flex-1 touch-pan-y touch-pinch-zoom items-center justify-center px-2 select-none sm:px-20"
          onPointerDown={(e) => { if (!e.isPrimary) settle(); else start.current = e.pointerType !== 'mouse' && (visualViewport?.scale ?? 1) <= 1.05 ? { x: e.clientX, y: e.clientY } : null }}
          onPointerMove={drag} onPointerCancel={settle}
          onPointerUp={(e) => {
            const s = start.current, dx = s ? e.clientX - s.x : 0, to = index + (dx < 0 ? 1 : -1)
            if (s && pictures[to] && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.4) { start.current = null; go(to) } else settle()
          }}>
          <div key={index} ref={frame} className={cx('group flex size-full items-center justify-center', ready !== index && '[&>img]:opacity-0')}>
            <PublicImage path={now.path} alt={now.alt} eager large onShape={arrive} className="max-h-full max-w-full object-contain" />
            {ready !== index && <span className="absolute [animation:fade_0.3s_ease-out_0.4s_backwards] group-has-[[role=img]]:hidden"><HangerIcon className="swinging w-12 text-white/70" /></span>}
          </div>
        </div>
        <div data-chrome className="fade-in flex items-center gap-3 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous picture" className={BTN}><ChevronLeft className="size-6" aria-hidden /></button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center"><span key={index} className="fade-in block"><span className="block truncate font-display text-xl font-bold">{now.title}</span><span className="line-clamp-2 text-sm text-white/80">{now.alt}</span></span></p>
          <button type="button" onClick={() => go(index + 1)} disabled={index === pictures.length - 1} aria-label="Next picture" className={BTN}><ChevronRight className="size-6" aria-hidden /></button>
        </div>
      </div>
    </dialog>
  )
}

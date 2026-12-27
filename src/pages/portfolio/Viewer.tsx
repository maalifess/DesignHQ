import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { publicUrl } from '@/lib/images'
import { PublicImage } from './PublicImage'

export interface ViewerPicture { path: string; alt: string; title: string }
const BTN = 'inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/25 focus-visible:outline-white disabled:opacity-30'

/** Full-screen pictures: arrow keys, Home and End, Escape, buttons, or swipe. */
export function Viewer({ pictures, index, onIndex, onClose }: { pictures: ViewerPicture[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const now = pictures[index]
  const go = (i: number) => { if (i >= 0 && i < pictures.length) onIndex(i) }
  useLayoutEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => { if (d?.open) d.close() } }, [])
  useEffect(() => { document.documentElement.style.overflow = 'hidden'; return () => { document.documentElement.style.overflow = '' } }, [])
  useEffect(() => { for (const i of [index + 1, index - 1]) if (pictures[i]) new Image().src = publicUrl(pictures[i].path) }, [index, pictures])
  if (!now) return null
  return (
    <dialog ref={ref} aria-label="Pictures" onCancel={(e) => { e.preventDefault(); onClose() }}
      onKeyDown={(e) => {
        const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: pictures.length - 1 }[e.key]
        if (to !== undefined) { e.preventDefault(); go(to) }
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#14060b] p-0 text-white">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 p-3 sm:px-5"><p className="font-display text-lg tabular-nums">{index + 1} of {pictures.length}</p><button type="button" autoFocus onClick={onClose} aria-label="Close pictures" className={BTN}><X className="size-5" aria-hidden /></button></div>
        <div className="flex min-h-0 flex-1 touch-pan-y touch-pinch-zoom items-center justify-center px-2 select-none sm:px-20"
          onPointerDown={(e) => { start.current = e.isPrimary && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY } : null }}
          onPointerCancel={() => { start.current = null }}
          onPointerUp={(e) => {
            const s = start.current; start.current = null
            if (!s || (visualViewport?.scale ?? 1) > 1.05) return
            const dx = e.clientX - s.x
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.4) go(index + (dx < 0 ? 1 : -1))
          }}>
          <PublicImage path={now.path} alt={now.alt} eager large className="max-h-full max-w-full object-contain" />
        </div>
        <div className="flex items-center gap-3 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous picture" className={BTN}><ChevronLeft className="size-6" aria-hidden /></button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center"><span className="block truncate font-display text-xl font-bold">{now.title}</span><span className="line-clamp-2 text-sm text-white/80">{now.alt}</span></p>
          <button type="button" onClick={() => go(index + 1)} disabled={index === pictures.length - 1} aria-label="Next picture" className={BTN}><ChevronRight className="size-6" aria-hidden /></button>
        </div>
      </div>
    </dialog>
  )
}

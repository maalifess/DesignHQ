import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { fadeAway } from '@/lib/motion'
import { useToasts } from '@/lib/toast'
import { cx } from '@/ui'

/** Lives in the browser's top layer so messages stay visible above open dialogs. */
export function Toaster() {
  const { items, remove } = useToasts()
  const ref = useRef<HTMLDivElement>(null)
  const close = (id: number) => { fadeAway(ref.current?.querySelector<HTMLElement>(`[data-toast='${id}']`) ?? null, 'item'); remove(id) }
  useEffect(() => { const el = ref.current; if (!el) return; if (el.matches(':popover-open')) el.hidePopover(); if (items.length) el.showPopover() }, [items])
  return (
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="fixed inset-auto top-[calc(var(--stick)+1rem)] left-1/2 m-0 w-[min(26rem,calc(100vw-1.5rem))] -translate-x-1/2 space-y-2 overflow-visible bg-transparent p-0 lg:top-auto lg:bottom-6">
      {items.map((t) => {
        const I = { ok: CircleCheck, error: CircleAlert, info: Info }[t.kind]
        return <div key={t.id} data-toast={t.id} className={cx('[animation:toast-in_0.42s_var(--ease-spring)] flex items-center gap-3 rounded-xl py-2 pr-1.5 pl-4 font-medium shadow-float', t.kind === 'error' ? 'bg-bad-soft text-bad' : 'bg-ink text-paper')}><I className="pop-in size-4.5 shrink-0 [animation-delay:0.12s]" aria-hidden /><span className="min-w-0 flex-1 py-1 break-words">{t.message}</span>{t.action && <button type="button" className="min-h-9 rounded-md px-3 font-bold underline underline-offset-3" onClick={() => { t.action!.run(); close(t.id) }}>{t.action.label}</button>}<button type="button" aria-label="Dismiss" className="flex size-9 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100" onClick={() => close(t.id)}><X className="size-4" aria-hidden /></button></div>
      })}
    </div>
  )
}

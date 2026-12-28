// Lists that glide, titles that get crossed off and totals that count, for the collection, materials, patterns and fit book pages.
import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { calm, fadeAway, useCount, useGlide, useStagger } from '@/lib/motion'
import { cx } from '@/ui'

/** Moving an item on the page would start its arrival again, so once a list has settled its pictures and bars stay put. */
export const SETTLED = '[&_:is(img,.tape-in)]:animate-none!'
/** A list whose items arrive one after another, then glide whenever it is sorted, filtered or changed. Give each item a `data-flip`. */
export function GlideList({ className, ...rest }: ComponentPropsWithoutRef<'ul'>) {
  const box = useGlide<HTMLUListElement>(), first = useStagger()
  return <ul ref={box} className={cx('relative', first || SETTLED, className)} {...rest} />
}
const place = (el: HTMLElement, box: HTMLElement) => { let x = 0, y = 0; for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop } return { el, x, y } }
/** For a list that is also dragged: it glides only for a change announced by calling the second thing returned, just beforehand. */
export function useGlideOnce<T extends HTMLElement>() {
  const box = useRef<T>(null), was = useRef<ReturnType<typeof look> | null>(null)
  const look = () => new Map([...(box.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])].map((el) => [el.dataset.flip!, place(el, box.current!)]))
  useLayoutEffect(() => {
    const old = was.current
    if (!old) return
    for (const [id, { el, x, y }] of look()) {
      const from = old.get(id)
      if (!from || (from.x === x && from.y === y)) continue
      was.current = null
      el.animate([{ translate: `${from.x - x}px ${from.y - y}px` }, { translate: '0 0' }], { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    }
  })
  return [box, () => { if (calm()) return; const now = (was.current = look()); setTimeout(() => { if (was.current === now) was.current = null }, 400) }] as const
}
/** Keeps something just ticked where it was for a moment, so the tick is seen before it moves on. */
export function useHold() {
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const hold = (id: string, leaving?: () => void) => {
    if (calm() || held.has(id)) return
    setHeld((h) => new Set(h).add(id))
    setTimeout(() => { leaving?.(); setHeld((h) => { const n = new Set(h); n.delete(id); return n }) }, 620)
  }
  return [held, hold] as const
}
/** Fades out a list item. Call just before it goes. */
export function letLeave(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-flip="${id}"]`)
  if (el) el.className += ` ${SETTLED}`
  fadeAway(el, 'item')
}
/** A title with a line drawn through it once it is done. */
export const Struck = ({ done, children }: { done: boolean; children: ReactNode }) => <span className={cx('bg-[linear-gradient(currentColor,currentColor)] bg-[position:0_58%] bg-no-repeat transition-[background-size] duration-450 ease-out print:bg-none', done ? 'bg-[length:100%_1.5px]' : 'bg-[length:0%_1.5px]')}>{children}</span>
/** An amount in hundredths that counts to its new value in whole units, then lands exactly. */
export function useTally(cents: number) {
  const now = useCount(cents)
  return now === cents ? cents : Math.round(now / 100) * 100
}

// Movement for the whole app: swinging hangers, sliding highlights, things closing, lists rearranging.
// Everything here does nothing when the device asks for reduced motion.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'

const quiet = matchMedia('(prefers-reduced-motion: reduce)')
export const calm = () => quiet.matches
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// ── Swinging ────────────────────────────────────────────────────────────────
// Each `.sway` element is a small pendulum. A push only adds speed, so it always swings to a natural stop,
// whether or not the pointer is still there. `data-sway` is the widest angle in degrees (4 when left out).
interface Swing { angle: number; speed: number; pull: number; drag: number }
const swings = new Map<HTMLElement, Swing>()
let frame = 0, before = 0

function tick(now: number) {
  const time = clamp((now - before) / 1000, 0, 0.1), steps = Math.max(1, Math.ceil(time * 120)), h = time / steps
  before = now
  for (const [el, s] of swings) {
    for (let i = 0; i < steps; i++) { s.speed += (-s.pull * s.angle - s.drag * s.speed) * h; s.angle += s.speed * h }
    if (!el.isConnected || (Math.abs(s.angle) < 0.05 && Math.abs(s.speed) < 0.5)) { el.style.rotate = ''; el.style.willChange = ''; swings.delete(el) } else el.style.rotate = `${s.angle.toFixed(3)}deg`
  }
  frame = swings.size ? requestAnimationFrame(tick) : 0
}
const widest = (el: HTMLElement) => Number(el.dataset.sway) || 4
function swingOf(el: HTMLElement): Swing {
  const known = swings.get(el)
  if (known) return known
  // Long things swing slower than short ones.
  const beat = (2 * Math.PI) / clamp(0.62 + el.getBoundingClientRect().height / 460, 0.7, 1.3)
  const s = { angle: 0, speed: 0, pull: beat * beat, drag: 0.32 * beat }
  swings.set(el, s)
  el.style.willChange = 'rotate'
  if (!frame) { before = performance.now(); frame = requestAnimationFrame(tick) }
  return s
}
/** Pushes the foot of a hanging thing. 1 is a full push to the right, -1 a full push to the left. */
export function push(el: HTMLElement, way: number) {
  if (calm()) return
  const s = swingOf(el), top = widest(el) * Math.sqrt(s.pull) * 1.15
  s.speed = clamp(s.speed - way * widest(el) * Math.sqrt(s.pull), -top, top)
}
/** Lets go of something held out to one side, as when it has just been hung up. */
export function letGo(el: HTMLElement, angle: number) { if (!calm()) swingOf(el).angle = angle }

/** Watches the pointer and pushes hangers the way it is travelling. Call once. `.sway-host` pushes every `.sway` inside it. */
export function startSwaying() {
  let x = 0, at = 0, pace = 0, host: Element | null = null, pushed = 0, way = 0
  const track = (e: PointerEvent) => {
    const gap = e.timeStamp - at
    if (gap > 0) { pace = gap > 120 ? Math.sign(e.clientX - x) * 0.2 : pace * 0.5 + ((e.clientX - x) / gap) * 0.5; x = e.clientX; at = e.timeStamp }
  }
  const hit = (strength: number, now: number) => {
    if (!host) return
    pushed = now
    for (const el of host.matches('.sway') ? [host] : host.querySelectorAll('.sway')) push(el as HTMLElement, way * strength)
  }
  addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return
    track(e)
    const next = (e.target as Element).closest?.('.sway, .sway-host') ?? null
    const top = next?.parentElement?.closest('.sway-host') ?? next
    if (top === host) return
    host = top
    if (!host) return
    const box = host.getBoundingClientRect()
    way = Math.abs(pace) > 0.03 ? Math.sign(pace) : e.clientX < box.left + box.width / 2 ? 1 : -1
    hit(clamp(0.55 + Math.abs(pace) * 0.3, 0.55, 1), e.timeStamp)
  }, { passive: true })
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    track(e)
    // Turning back while still over it pushes it the other way.
    if (host && Math.abs(pace) > 0.3 && Math.sign(pace) !== way && e.timeStamp - pushed > 160) { way = Math.sign(pace); hit(0.7, e.timeStamp) }
  }, { passive: true })
  document.documentElement.addEventListener('pointerleave', () => { host = null; pace = 0 })
}
/** For something that arrives along a rail: it trails behind, then swings to rest. Pair with the `hang-in` class. */
export function useHangIn<T extends HTMLElement>(order = 0): RefObject<T | null> {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || calm()) return
    const t = setTimeout(() => letGo(el, -widest(el) * 1.4), 60 + Math.min(order, 8) * 60)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

// ── A highlight that slides to the chosen item ──────────────────────────────
/** Put this first inside a `relative` box. It covers whichever element matches `on`, and glides when that changes. */
export function Pill({ on, className }: { on: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), shown = useRef(false)
  const place = (glide: boolean) => {
    const el = ref.current, box = el?.parentElement, to = box?.querySelector<HTMLElement>(on)
    if (!el || !box) return
    if (!to?.offsetWidth) { el.style.opacity = '0'; shown.current = false; return }
    let left = 0, top = 0
    for (let n: HTMLElement | null = to; n && n !== box; n = n.offsetParent as HTMLElement | null) { left += n.offsetLeft; top += n.offsetTop }
    const still = !glide || !shown.current
    if (still) el.style.transition = 'none'
    el.style.cssText += `;opacity:1;width:${to.offsetWidth}px;height:${to.offsetHeight}px;translate:${left}px ${top}px`
    if (still) { void el.offsetWidth; el.style.transition = '' }
    shown.current = true
  }
  useLayoutEffect(() => place(true))
  useEffect(() => {
    const box = ref.current?.parentElement
    if (!box) return
    const watch = new ResizeObserver(() => place(false))
    watch.observe(box)
    return () => watch.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} aria-hidden className={`pill ${className ?? ''}`} style={{ opacity: 0 }} />
}

// ── One screen becoming another ──────────────────────────────────────────────
let turns = 0
/** 'page' morphs the wine wall of one screen into the next (anything with class `wall`). 'theme' leaves the drawing to the caller. */
export function turn(kind: 'page' | 'theme', change: () => void): ViewTransition | null {
  if (calm() || document.hidden || !document.startViewTransition) { change(); return null }
  const mine = ++turns, root = document.documentElement
  root.dataset.turn = kind
  const t = turning = document.startViewTransition(() => flushSync(change))
  t.ready.catch(() => {}) // skipped when another follows at once; the change itself still happens
  void t.finished.catch(() => {}).then(() => { if (mine === turns) { delete root.dataset.turn; turning = null } })
  return t
}
// During a turn the browser keeps the real page out of the pointer's reach. A press ends the turn at once, and its click is passed on.
let turning: ViewTransition | null = null, early = false
addEventListener('pointerdown', () => { early = Boolean(turning); turning?.skipTransition() }, { capture: true, passive: true })
addEventListener('click', (e) => {
  if (!early || e.target !== document.documentElement) return
  early = false
  const under = document.elementFromPoint(e.clientX, e.clientY), el = under?.closest<HTMLElement>('button, a, label, input, select, textarea, summary, [role]') ?? under
  if (!(el instanceof HTMLElement) || el === document.documentElement) return
  el.focus({ preventScroll: true }); el.click()
}, true)

// ── Closing ─────────────────────────────────────────────────────────────────
/** React takes closed things away at once, so a lifeless copy fades out in their place. Call just before removal. */
export function fadeAway(el: HTMLElement | null, kind: 'dialog' | 'menu' | 'item') {
  if (!el || calm() || document.hidden) return
  const box = el.getBoundingClientRect()
  if (!box.width || !box.height) return
  const copy = document.createElement('div')
  copy.className = el.className
  copy.append(...[...el.childNodes].map((n) => n.cloneNode(true)))
  const typed = el.querySelectorAll('textarea, select'), blank = copy.querySelectorAll('textarea, select')
  typed.forEach((t, i) => { (blank[i] as HTMLSelectElement).value = (t as HTMLSelectElement).value })
  copy.querySelectorAll('[id], [name]').forEach((n) => { n.removeAttribute('id'); n.removeAttribute('name') })
  const layer = document.createElement('div')
  layer.inert = true
  layer.ariaHidden = 'true'
  layer.dataset.leaving = kind
  layer.popover = 'manual'
  layer.style.cssText = 'position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;overflow:visible;background:none;pointer-events:none'
  copy.style.cssText = `position:fixed;margin:0;max-width:none;max-height:none;animation:none;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`
  layer.append(copy)
  document.body.append(layer)
  layer.showPopover()
  const speed = kind === 'dialog' ? 190 : 130
  if (kind === 'dialog') layer.animate([{ background: 'var(--veil)' }, { background: 'transparent' }], { duration: speed, easing: 'ease-in' })
  copy.animate([{ opacity: 1 }, { opacity: 0, ...(kind === 'dialog' ? { translate: '0 10px', scale: '0.975' } : { scale: '0.97' }) }], { duration: speed, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' })
  setTimeout(() => layer.remove(), speed)
}

// ── Lists ───────────────────────────────────────────────────────────────────
/** 'stagger' while a list first appears, then nothing, so sorting or dragging later doesn't replay it. */
export function useStagger(ready = true): string {
  const [on, setOn] = useState(true)
  useEffect(() => { if (!ready) return; const t = setTimeout(() => setOn(false), 1000); return () => clearTimeout(t) }, [ready])
  return on ? 'stagger' : ''
}
type Places = Map<string, { x: number; y: number; el: HTMLElement }>
function places(root: HTMLElement): Places {
  const now: Places = new Map()
  for (const el of root.querySelectorAll<HTMLElement>('[data-flip]')) {
    let x = 0, y = 0
    for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop }
    now.set(el.dataset.flip!, { x, y, el })
  }
  return now
}
/**
 * Items glide to their new places when a list is filtered, sorted or added to. To fade out one that goes, call fadeAway on it first.
 * Put the ref on a `relative` box and `data-flip={id}` on each item. Not for drag-and-drop lists, which move themselves.
 */
export function useGlide<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null)
  const seen = useRef<Places | null>(null), watched = useRef<{ root: HTMLElement; size: ResizeObserver } | null>(null)
  useLayoutEffect(() => () => { watched.current?.size.disconnect(); watched.current = null }, [])
  useLayoutEffect(() => {
    const root = ref.current
    if (watched.current?.root !== root) {
      watched.current?.size.disconnect()
      // A picture that loads or a window that changes size moves things too. That is only noted, so the next glide starts from the right place.
      watched.current = root && { root, size: new ResizeObserver(() => { seen.current = places(root) }) }
      watched.current?.size.observe(watched.current.root)
    }
    if (!root) { seen.current = null; return }
    const old = seen.current, now = places(root)
    seen.current = now
    if (!old || calm() || now.size > 150) return
    for (const [id, to] of now) {
      const from = old.get(id)
      if (!from) { if (old.size) to.el.animate([{ opacity: 0, scale: '0.96' }, { opacity: 1, scale: '1' }], { duration: 260, easing: OUT }) } else {
        const x = from.x - to.x, y = from.y - to.y
        if ((Math.abs(x) > 1 || Math.abs(y) > 1) && Math.hypot(x, y) < 1600) to.el.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 360, easing: OUT })
      }
    }
  })
  return ref
}
/** Counts up to a number when it first appears, and between values after that. */
export function useCount(value: number, ms = 700): number {
  const [shown, setShown] = useState(() => (calm() ? value : 0)), at = useRef(shown)
  useEffect(() => {
    const from = at.current
    if (from === value) return
    if (calm()) { at.current = value; setShown(value); return }
    let id = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = clamp((now - start) / ms, 0, 1)
      at.current = t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 4)
      setShown(at.current)
      if (t < 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [value, ms])
  return shown
}

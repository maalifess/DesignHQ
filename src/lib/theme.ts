import { create } from 'zustand'
import { turn } from './motion'

export type ThemeChoice = 'light' | 'dark' | 'system'
const KEY = 'atelier-theme'
const system = matchMedia('(prefers-color-scheme: dark)')
const isDark = (c: ThemeChoice) => c === 'dark' || (c === 'system' && system.matches)
const apply = (c: ThemeChoice) => {
  const dark = isDark(c)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#190910' : '#7a0c26')
}
const read = (): ThemeChoice => { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' }

// The new theme opens out in a circle from wherever she last pressed.
let from = { x: innerWidth / 2, y: innerHeight / 2 }
addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY } }, { capture: true, passive: true })
function reveal(change: () => void) {
  const far = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y))
  turn('theme', change)?.ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0 at ${from.x}px ${from.y}px)`, `circle(${far}px at ${from.x}px ${from.y}px)`] }, { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' })
  }).catch(() => {})
}
export const useTheme = create<{ choice: ThemeChoice; set: (c: ThemeChoice) => void }>((set, get) => ({
  choice: read(),
  set: (choice) => {
    const change = () => { localStorage.setItem(KEY, choice); apply(choice); set({ choice }) }
    if (isDark(choice) === isDark(get().choice)) change(); else reveal(change)
  },
}))
apply(read())
system.addEventListener('change', () => apply(read()))

import { create } from 'zustand'
import { turn } from './motion'

export type ThemeChoice = 'light' | 'dark' | 'system'
/** The colours are in src/themes.css. `bar` is the browser's own bar on a phone, in daylight and by lamplight. */
export const PALETTES = [
  { id: 'atelier', name: 'Atelier', swatches: ['#7a0c26', '#c05070', '#f5c330', '#eceff3'], bar: ['#7a0c26', '#190910'] },
  { id: 'holst', name: 'Holst', swatches: ['#140917', '#231029', '#371b3e', '#4f2e52', '#7a5b7e', '#ad97b0', '#e2d8e4'], bar: ['#4f2e52', '#140917'] },
  { id: 'blush', name: 'Blush', swatches: ['#9d1242', '#c74459', '#ff7c4f', '#ffd08e'], bar: ['#9d1242', '#1d090b'] },
  { id: 'ocean', name: 'Ocean Blue', swatches: ['#03045e', '#0277b6', '#48cbe4', '#cbf0f8'], bar: ['#03045e', '#031322'] },
  { id: 'pinheiro', name: 'Pinheiro', swatches: ['#0b2a24', '#15574a', '#2e9e7e', '#b7e7ce'], bar: ['#15574a', '#06120f'] },
  { id: 'violet-dusk', name: 'Violet Dusk', swatches: ['#502d55', '#935073', '#f6dbc0', '#f8f4e9'], bar: ['#502d55', '#170d25'] },
  { id: 'ember', name: 'Ember', swatches: ['#161e2f', '#242f49', '#384358', '#ffa586', '#b51a2b', '#541a2e'], bar: ['#242f49', '#161e2f'] },
] as const
export type PaletteId = (typeof PALETTES)[number]['id']

const KEY = 'atelier-theme', PALETTE_KEY = 'atelier-palette'
const system = matchMedia('(prefers-color-scheme: dark)')
const isDark = (c: ThemeChoice) => c === 'dark' || (c === 'system' && system.matches)
const read = (): ThemeChoice => { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' }
const readPalette = (): PaletteId => PALETTES.find((p) => p.id === localStorage.getItem(PALETTE_KEY))?.id ?? 'atelier'
let plain = false // a public page is showing
const apply = () => {
  const dark = isDark(read()), id = plain ? 'atelier' : readPalette(), root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.palette = id
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', PALETTES.find((p) => p.id === id)!.bar[dark ? 1 : 0])
}
/** A published portfolio looks the same to everyone, whatever colours the person looking has chosen for their own studio. Returns the way back. */
export function wearDefault() { plain = true; apply(); return () => { plain = false; apply() } }

// The new theme opens out in a circle from wherever she last pressed.
let from = { x: innerWidth / 2, y: innerHeight / 2 }
addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY } }, { capture: true, passive: true })
function reveal(change: () => void) {
  const far = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y))
  turn('theme', change)?.ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0 at ${from.x}px ${from.y}px)`, `circle(${far}px at ${from.x}px ${from.y}px)`] }, { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' })
  }).catch(() => {})
}
export const useTheme = create<{ choice: ThemeChoice; palette: PaletteId; set: (c: ThemeChoice) => void; setPalette: (p: PaletteId) => void }>((set, get) => ({
  choice: read(), palette: readPalette(),
  set: (choice) => {
    const change = () => { localStorage.setItem(KEY, choice); apply(); set({ choice }) }
    if (isDark(choice) === isDark(get().choice)) change(); else reveal(change)
  },
  setPalette: (palette) => { if (palette !== get().palette) reveal(() => { localStorage.setItem(PALETTE_KEY, palette); apply(); set({ palette }) }) },
}))
apply()
system.addEventListener('change', apply)

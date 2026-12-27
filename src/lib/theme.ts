import { create } from 'zustand'
export type ThemeChoice = 'light' | 'dark' | 'system'
const KEY = 'atelier-theme'
const system = matchMedia('(prefers-color-scheme: dark)')
const apply = (c: ThemeChoice) => {
  const dark = c === 'dark' || (c === 'system' && system.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#190910' : '#7a0c26')
}
const read = (): ThemeChoice => { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' }
export const useTheme = create<{ choice: ThemeChoice; set: (c: ThemeChoice) => void }>((set) => ({ choice: read(), set: (choice) => { localStorage.setItem(KEY, choice); apply(choice); set({ choice }) } }))
apply(read())
system.addEventListener('change', () => apply(read()))

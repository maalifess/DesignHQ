import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Every theme, light and dark, keeps its text readable (WCAG AA) and its controls visible.
const css = ['../src/index.css', '../src/themes.css'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
const names = [...new Set([...css.matchAll(/data-palette='([\w-]+)'/g)].map((m) => m[1]))]
const block = (selector: string) => Object.fromEntries([...(css.split(`${selector} {`)[1] ?? '').split('\n}')[0].matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
const base = { light: block("[data-theme='light']"), dark: block("\n[data-theme='dark']") }
const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const TEXT = [
  ...['paper', 'surface', 'sunk', 'raised'].flatMap((b) => [['ink', b], ['ink-2', b], ['accent', b], ['chalk', b]]),
  ['on-wine', 'wine'], ['on-wine', 'wine-hover'], ['accent', 'blush'], ['ink', 'blush'], ['chalk', 'chalk-soft'], ['tape-ink', 'tape-soft'], ['good', 'good-soft'], ['bad', 'bad-soft'],
  ['good', 'surface'], ['bad', 'surface'], ['bad', 'paper'],
]

it('finds the six palettes', () => expect(names).toHaveLength(6))
describe.each(['atelier', ...names])('%s', (name) => {
  it.each(['light', 'dark'] as const)('%s', (mode) => {
    const own = name === 'atelier' ? {} : block(`[data-palette='${name}'][data-theme='${mode}']`), t: Record<string, string> = { ...base[mode], ...own }
    if (name !== 'atelier') expect(Object.keys(own).length).toBeGreaterThanOrEqual(16)
    const poor = TEXT.filter(([a, b]) => ratio(t[a], t[b]) < 4.5).map(([a, b]) => `${a} on ${b} ${ratio(t[a], t[b]).toFixed(2)}`)
    if (ratio('#2a1019', t.tape) < 4.5) poor.push('writing on the tape')
    if (ratio('#ffffff', t.deep) < 4.5) poor.push('the chosen menu item')
    const top = (css.split(name === 'atelier' ? (mode === 'light' ? "[data-theme='light'] {" : "\n[data-theme='dark'] {") : `[data-palette='${name}'][data-theme='${mode}'] {`)[1].match(/--velvet: linear-gradient\(168deg, (#\w{6})/) ?? [])[1]
    if (ratio('#ffffff', top!) < 5) poor.push('the menu')
    expect(poor).toEqual([])
  })
})

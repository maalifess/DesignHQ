import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { Room } from '@/app/Room'
import { PALETTES, useTheme } from '@/lib/theme'
import { cx, Panel, Segmented } from '@/ui'

/** Light or dark, and which colours. Both belong to this device, so they work before anything has loaded. */
export function Appearance() {
  const { choice, palette, set, setPalette } = useTheme()
  return (
    <Panel className="divide-y divide-line py-1!">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-4">
        <div><h2 className="font-semibold">Light or dark</h2><p className="text-sm text-ink-2">Works with every colour theme.</p></div>
        <Segmented label="Light or dark" value={choice} onChange={set} options={[{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'Match device', icon: Monitor }]} />
      </div>
      <div className="py-4">
        <h2 className="font-semibold">Colour theme</h2>
        <p className="text-sm text-ink-2">For this device only. Your public portfolio keeps its own colours.</p>
        <div role="group" aria-label="Colour theme" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {PALETTES.map((p) => { const on = p.id === palette; return (
            <button key={p.id} type="button" aria-pressed={on} onClick={() => setPalette(p.id)} className={cx('min-w-0 rounded-xl border-2 p-2 text-left transition-[border-color,background-color,scale] duration-200 active:scale-98', on ? 'border-accent bg-blush/45' : 'border-line hover:border-line-strong')}>
              <Room palette={p.id} look={choice} className="h-20 w-full sm:h-24" />
              <span className="flex min-h-8 items-center justify-between gap-2 px-1 pt-1.5 font-semibold"><span className="truncate">{p.name}</span>{on && <span aria-hidden className="pop-in flex size-5 shrink-0 items-center justify-center rounded-full bg-wine text-on-wine"><Check className="size-3.5" strokeWidth={3} /></span>}</span>
              <span aria-hidden className="mx-1 mt-1 mb-1 flex h-3 overflow-hidden rounded-xs border border-edge">{p.swatches.map((hex) => <i key={hex} className="h-full flex-1" style={{ background: hex }} />)}</span>
            </button>) })}
        </div>
      </div>
    </Panel>
  )
}

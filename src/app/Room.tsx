import type { PaletteId } from '@/lib/theme'
import { cx } from '@/ui'

const CLOTHS = ['bg-wine', 'bg-accent', 'bg-tape']
const Scene = ({ palette, look, className }: { palette: PaletteId; look: 'light' | 'dark'; className?: string }) => (
  <span data-palette={palette} data-theme={look} className={cx('absolute inset-0 bg-paper', className)}>
    <i className="absolute inset-y-0 left-0 w-[22%] bg-(image:--velvet)" />
    <i className="absolute inset-y-[14%] right-[6%] left-[28%] rounded-sm border border-line bg-surface" />
    <i className="absolute top-[26%] right-[6%] left-[28%] h-0.75 bg-linear-to-b from-(--rail-hi) to-(--rail-lo)" />
    {CLOTHS.map((c, i) => <i key={c} className={cx('garment absolute top-[28%] h-[44%] w-[14%]', c)} style={{ left: `${34 + i * 19}%` }} />)}
  </span>
)
/** A tiny studio wearing a theme, by day, by lamp, or half and half. Size it from outside. */
export const Room = ({ palette, look, className }: { palette: PaletteId; look: 'light' | 'dark' | 'system'; className?: string }) => (
  <span aria-hidden className={cx('relative isolate block overflow-hidden rounded-lg border border-line', className)}>
    <Scene palette={palette} look={look === 'dark' ? 'dark' : 'light'} />
    {look === 'system' && <Scene palette={palette} look="dark" className="[clip-path:polygon(62%_0,100%_0,100%_100%,38%_100%)]" />}
  </span>
)

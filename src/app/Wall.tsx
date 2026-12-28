import type { ReactNode } from 'react'
import { useHangIn } from '@/lib/motion'
import { cx, HangerIcon } from '@/ui'

/** The wine wall with a steel rail that signing in and the welcome share. It turns into the sidebar when the studio opens. */
export const Wall = ({ children, className, rail = 'top-[17%]' }: { children: ReactNode; className?: string; rail?: string }) => (
  <div className={cx('wall stitched relative isolate overflow-hidden bg-(image:--velvet)', className)}>
    <div aria-hidden className={cx('absolute inset-x-0 h-2.5 bg-linear-to-b from-[#f6f7fa] to-[#8d92a1] shadow-[0_5px_9px_-3px_rgb(0_0_0/0.5)]', rail)} />
    {children}
  </div>
)

const CLOTHS = [{ tall: 56, stripes: [['#f3d9df', 5], ['#c05070', 2], ['#5a0619', 1]] }, { tall: 47, stripes: [['#dbe7f3', 2], ['#2f5f8f', 4], ['#16324f', 1]] }, { tall: 62, stripes: [['#fcefc0', 3], ['#f5c330', 3], ['#8a6a00', 2]] }] as const
function Cloth({ at }: { at: number }) {
  const ref = useHangIn<HTMLDivElement>(at), { tall, stripes } = CLOTHS[at]
  return (
    <div className="hang-in" style={{ animationDelay: `${at * 70}ms` }}><div ref={ref} data-sway="5" className="sway flex flex-col items-center" style={{ marginTop: -14 }}>
      <HangerIcon className="relative z-10 w-14 text-white lg:w-20" />
      <div className="-mt-2 w-full [filter:drop-shadow(0_12px_14px_rgb(0_0_0/0.35))] lg:-mt-3"><div className="garment drape flex" style={{ height: `${tall}vh` }}>{stripes.map(([hex, wide]) => <span key={hex} className="h-full" style={{ background: hex, flex: wide }} />)}</div></div>
    </div></div>
  )
}
/** The three garments on the sign-in screen. */
export const Rack = () => <div aria-hidden className="absolute inset-x-[7%] top-[17%] grid grid-cols-3 gap-[4%]">{CLOTHS.map((_, i) => <Cloth key={i} at={i} />)}</div>

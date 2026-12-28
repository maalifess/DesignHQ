import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Wall } from '@/app/Wall'
import { calm, push, useHangIn } from '@/lib/motion'
import { cx } from '@/ui'
import { partOfDay } from '@/pages/studio/summary'
import { MAKES, type Answers } from './answers'
import { blend, CENTRE, CUTS, outline, TOP, type Cut, type CutName } from './shapes'

const CALICO = '#efe4d0', WIDE = [5, 2, 3, 1, 2]
/** The newest choice decides the cut, so the garment answers every tap. */
export const cutOf = (makes: string[]): CutName => { const c = [...makes].reverse().map((id) => MAKES.find((m) => m.id === id)?.cut).find((x) => x && x !== 'bag'); return (c as CutName | undefined) ?? 'dress' }

function useCut(to: Cut): Cut {
  const [now, setNow] = useState(to), at = useRef(to)
  useEffect(() => {
    const from = at.current
    if (from === to) return
    if (calm()) { at.current = to; setNow(to); return }
    let id = 0
    const began = performance.now()
    const step = (time: number) => {
      const t = Math.min((time - began) / 620, 1), s = t - 1
      at.current = t === 1 ? to : blend(from, to, 1 + 2.3 * s ** 3 + 1.3 * s ** 2) // goes a touch too far, then settles, like cloth
      setNow(at.current)
      if (t < 1) id = requestAnimationFrame(step)
    }
    id = requestAnimationFrame(step)
    return () => cancelAnimationFrame(id)
  }, [to])
  return now
}
const fade = (on: boolean) => ({ opacity: on ? 1 : 0, transition: 'opacity 0.35s ease-out' })
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** A small picture of one cut, for the choices. */
export const Mini = ({ cut, className }: { cut: CutName | 'bag'; className?: string }) => cut === 'bag'
  ? <svg viewBox="30 50 240 350" className={className} aria-hidden><path d="M105 170c0-70 90-70 90 0" fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="round" /><path d="M70 165h160l18 170q2 22-20 22H72q-22 0-20-22Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="11" strokeLinejoin="round" /></svg>
  : <svg viewBox="30 50 240 350" className={className} aria-hidden><path d={outline(CUTS[cut])} fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="11" strokeLinejoin="round" /></svg>

export interface Sewn { label: boolean; patch: boolean; cloth: boolean; tape: boolean; buttons: boolean; tag: boolean; done: boolean }

function Garment({ a, sewn }: { a: Answers; sewn: Sewn }) {
  const id = useId(), name = cutOf(a.makes), c = useCut(CUTS[name]), d = outline(c)
  const ref = useHangIn<HTMLDivElement>(0)
  const told = useRef(''), side = useRef(1)
  // Every answer gives the hanger a nudge.
  const key = JSON.stringify([a.level, a.makes, a.palette, a.units, a.focus, a.time, sewn])
  useEffect(() => { if (told.current && told.current !== key && ref.current) push(ref.current, (side.current *= -1) * 0.5); told.current = key }, [key, ref])
  const typed = useRef(a.name + a.collection)
  useEffect(() => { const now = a.name + a.collection; if (typed.current !== now && ref.current) push(ref.current, (side.current *= -1) * 0.14); typed.current = now }, [a.name, a.collection, ref])

  const cloth = a.palette.length ? a.palette.map((s) => s.hex) : [CALICO], total = cloth.reduce((n, _, i) => n + WIDE[i], 0)
  const stripes = cloth.map((hex, i) => ({ hex, w: (WIDE[i] / total) * 300, at: (WIDE.slice(0, i).reduce((m, w) => m + w, 0) / total) * 300 }))
  const inside = name === 'jacket', labelY = inside ? TOP + 9 : TOP + c.dip + 11, first = Math.max(labelY + 40, 132)
  const size = Math.min(15, 78 / Math.max(a.name.trim().length, 1) + 3)
  return (
    <div ref={ref} data-sway="6" className="sway h-full" style={{ transformOrigin: '50% 4%' }}>
      <svg viewBox="0 0 300 430" className="h-full w-auto overflow-visible" aria-hidden>
        <defs>
          <clipPath id={`${id}c`}><path d={d} /></clipPath>
          <linearGradient id={`${id}f`}>{[[0, '#000', 0.26], [0.12, '#000', 0.04], [0.24, '#fff', 0.02], [0.32, '#fff', 0.2], [0.4, '#fff', 0.02], [0.52, '#000', 0.12], [0.6, '#000', 0.02], [0.72, '#fff', 0.16], [0.8, '#fff', 0.01], [0.9, '#000', 0.06], [1, '#000', 0.28]].map(([o, k, v]) => <stop key={o} offset={o} stopColor={k as string} stopOpacity={v} />)}</linearGradient>
          <linearGradient id={`${id}d`} x2="0" y2="1"><stop stopColor="#fff" stopOpacity="0.16" /><stop offset="0.4" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.2" /></linearGradient>
        </defs>
        <g fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"><path d="M138 27a12 12 0 1 1 17 11c-4 2-5 5-5 9v12" /><path d={`M150 58 ${n(CENTRE - c.shoulder + 7)} ${n(TOP + c.slope + 3)}M150 58 ${n(CENTRE + c.shoulder - 7)} ${n(TOP + c.slope + 3)}`} /></g>
        {/* The inside of the back, seen through the neck. */}
        <path d={`M${n(CENTRE - c.neck)} ${TOP} Q${CENTRE} ${TOP + 9} ${n(CENTRE + c.neck)} ${TOP} L${n(CENTRE + c.neck)} ${TOP + 2} Q${CENTRE} ${n(TOP + c.dip * 2 + 6)} ${n(CENTRE - c.neck)} ${TOP + 2}Z`} fill={cloth[0]} style={{ filter: 'brightness(0.68)' }} />
        <g style={{ filter: 'drop-shadow(0 14px 12px rgb(0 0 0 / 0.32))' }}>
          <g clipPath={`url(#${id}c)`}>
            <rect width="300" height="430" fill={CALICO} />
            {stripes.map(({ hex, at, w }) => <rect key={hex} width="1" height="430" fill={hex} style={{ transform: `translateX(${at}px) scaleX(${w + 0.6})`, transition: 'transform 0.6s var(--ease-out)' }} />)}
            <rect width="300" height="430" fill={`url(#${id}f)`} /><rect width="300" height="430" fill={`url(#${id}d)`} />
          </g>
          <path d={d} fill="none" stroke="#2a1019" strokeOpacity="0.32" strokeWidth="1.6" strokeLinejoin="round" />
        </g>
        {/* What tells one cut from another. */}
        <g fill="none" stroke="#2a1019" strokeOpacity="0.38" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <g style={fade(name === 'dress' || name === 'gown')}><path d={`M${n(CENTRE - c.waist)} ${n(c.waistY)} Q150 ${n(c.waistY + 9)} ${n(CENTRE + c.waist)} ${n(c.waistY)}`} /><path strokeOpacity="0.2" d={[-0.55, -0.2, 0.2, 0.55].map((k) => `M${n(CENTRE + k * c.waist)} ${n(c.waistY + 9)} Q${n(CENTRE + k * c.hip)} ${n(c.hipY)} ${n(CENTRE + k * c.hem)} ${n(c.hemY + 4)}`).join('')} /></g>
          <g style={fade(name === 'kurta')}><path d={`M150 ${n(TOP + c.dip)}V${n(TOP + c.dip + 58)}M143 ${n(TOP + c.dip)}V${n(TOP + c.dip + 62)}h14V${n(TOP + c.dip)}`} /><path d={`M${n(CENTRE - c.hip + 7)} ${n(c.hipY + 8)}L${n(CENTRE - c.hem + 8)} ${n(c.hemY)}M${n(CENTRE + c.hip - 7)} ${n(c.hipY + 8)}L${n(CENTRE + c.hem - 8)} ${n(c.hemY)}`} /></g>
          <g style={fade(name === 'jacket')}><path fill="rgb(42 16 25 / 0.16)" d={`M${n(CENTRE - c.neck)} ${TOP} L${n(CENTRE - 33)} ${TOP + 44} l10 5 -6 9 L150 ${n(TOP + c.dip + 40)} L${n(CENTRE + 6 + 23)} ${TOP + 58} l-6 -9 10 -5 L${n(CENTRE + c.neck)} ${TOP} Q150 ${n(TOP + c.dip * 2)} ${n(CENTRE - c.neck)} ${TOP}Z`} /><path d={`M150 ${n(TOP + c.dip + 40)}V${n(c.hemY + 4)}M${n(CENTRE - 46)} ${n(c.waistY + 22)}h24M${n(CENTRE + 22)} ${n(c.waistY + 22)}h24`} /></g>
          <g style={fade(name === 'shirt')}><path fill="rgb(255 255 255 / 0.2)" d={`M${n(CENTRE - c.neck)} ${TOP - 1} L150 ${n(TOP + c.dip + 2)} L${n(CENTRE - 19)} ${TOP + 26}ZM${n(CENTRE + c.neck)} ${TOP - 1} L150 ${n(TOP + c.dip + 2)} L${n(CENTRE + 19)} ${TOP + 26}Z`} /><path d={`M150 ${n(TOP + c.dip + 2)}V${n(c.hemY + 10)}`} /></g>
          <g style={fade(name === 'knit')}><path strokeOpacity="0.26" d={Array.from({ length: 15 }, (_, i) => { const at = CENTRE - c.hem + 4 + (i * (c.hem * 2 - 8)) / 14; return `M${n(at)} ${n(c.hemY - 14)}v14` }).join('')} /><path d={`M${n(CENTRE - c.hem - 1)} ${n(c.hemY - 15)} Q150 ${n(c.hemY - 9)} ${n(CENTRE + c.hem + 1)} ${n(c.hemY - 15)}`} /></g>
          <g style={fade(name === 'street')}><path d={`M112 ${n(c.hemY - 14)} L118 ${n(c.waistY + 14)} H182 L188 ${n(c.hemY - 14)}Z`} /></g>
        </g>
        {/* Loose tacking stitches, pulled out once everything is finished. */}
        <g fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="1.8" strokeDasharray="6 5" strokeLinecap="round" style={fade(!sewn.done)}><path d={`M150 ${n(TOP + c.dip + 4)}V${n(c.hemY + c.curve)}M${n(CENTRE - c.hem + 5)} ${n(c.hemY - 9)} Q150 ${n(c.hemY + c.curve * 1.6 - 9)} ${n(CENTRE + c.hem - 5)} ${n(c.hemY - 9)}`} /></g>
        {sewn.tape && <g><path className="draw-in [animation-duration:0.9s]" pathLength="1" d="M112 252C108 190 116 110 134 68M166 68C184 110 194 180 186 292" fill="none" stroke="#f5c330" strokeWidth="13" /><path className="fade-in [animation-delay:0.7s]" d="M112 252C108 190 116 110 134 68M166 68C184 110 194 180 186 292" fill="none" stroke="#2a1019" strokeOpacity="0.7" strokeWidth="6" strokeDasharray="1.4 7" transform="translate(3 0)" /><text key={a.units} x="186" y="307" textAnchor="middle" className="fade-in font-sans text-[13px] font-bold [animation-delay:0.6s]" fill="#fff">{a.units}</text></g>}
        {sewn.label && <g className="pop-in" style={box('50% 50%')}><rect x="108" y={labelY} width="84" height="24" rx="2" fill="#fffaf2" stroke="#7a0c26" strokeOpacity="0.35" /><path d={`M112 ${n(labelY + 4)}v16M188 ${n(labelY + 4)}v16`} stroke="#7a0c26" strokeWidth="1.6" strokeDasharray="3 2.4" /><text x="150" y={labelY + 12} dy="0.36em" textAnchor="middle" fill="#7a0c26" className="font-display font-bold" style={{ fontSize: size }}>{clip(a.name.trim(), 14) || 'Your name'}</text></g>}
        {sewn.patch && a.level && <g key={a.level} className="pop-in" style={box('50% 50%')} transform={`translate(${n(CENTRE + c.bust * 0.34)} ${n(c.armpit + 14)})`}><Patch level={a.level} /></g>}
        {sewn.buttons && a.focus.map((f, i) => <g key={f} className="pop-in" style={box('50% 50%')}><circle cx="150" cy={first + i * 25} r="7.5" fill="#f5c330" stroke="#8a6a00" strokeWidth="1.4" /><path d={`M147.6 ${first + i * 25 - 2.4}h.01M152.4 ${first + i * 25 - 2.4}h.01M147.6 ${first + i * 25 + 2.4}h.01M152.4 ${first + i * 25 + 2.4}h.01`} stroke="#5c4300" strokeWidth="2.4" strokeLinecap="round" /></g>)}
        {sewn.tag && a.collection.trim() && <g className="pop-in" style={box('50% 0')} transform={`translate(${n(CENTRE - c.waist - 6)} ${n(c.waistY)})`}><g data-sway="14" className="sway" style={box('50% 0')}><path d="M0 0v22" stroke="#fff" strokeWidth="1.5" /><path d="M-7 21H7L40 33V74H-40V33Z" fill="#fffaf2" stroke="#2a1019" strokeOpacity="0.25" /><circle cy="28" r="2.6" fill="#7a0c26" /><text y="57" textAnchor="middle" fill="#2a1019" className="font-display font-bold" style={{ fontSize: Math.min(13, 92 / a.collection.trim().length + 4) }}>{clip(a.collection.trim(), 15)}</text></g></g>}
      </svg>
    </div>
  )
}
const n = (v: number) => v.toFixed(1)
const box = (transformOrigin: string) => ({ transformBox: 'fill-box' as const, transformOrigin })
function Patch({ level }: { level: NonNullable<Answers['level']> }) {
  if (level === 'love') return <path d="M12 26C-8 12 2-4 12 6 22-4 32 12 12 26Z" fill="#c23b5b" stroke="#fff" strokeWidth="1.6" strokeDasharray="3 2" />
  if (level === 'teaching') return <path d="m12-3 4.4 9.2 10.1 1.3-7.4 7 1.9 10L12 19.700l-9 4.800 1.900-10-7.400-7 10.100-1.300Z" fill="#f5c330" stroke="#fff" strokeWidth="1.6" strokeDasharray="3 2" strokeLinejoin="round" />
  return (<>
    {level === 'studying' ? <><path d="M5-13h5V8H5z" fill="#f5c330" stroke="#8a6a00" /><path d="m5-13 2.500-6 2.500 6Z" fill="#fffaf2" stroke="#8a6a00" /><path d="M14-9h4V8h-4z" fill="#2f5f8f" /></>
      : <g fill="none" stroke="#e8eaf0" strokeWidth="2.600"><circle cx="6" cy="-9" r="4" /><circle cx="18" cy="-9" r="4" /><path d="M8-6 14 8M16-6 10 8" /></g>}
    <path d="M-1 0H25V21Q25 27 12 29Q-1 27-1 21Z" fill="#fffaf2" stroke="#7a0c26" strokeOpacity="0.5" /><path d="M2 5H22" stroke="#7a0c26" strokeWidth="1.500" strokeDasharray="3 2.400" />
  </>)
}

type Time = NonNullable<Answers['time']>
const SKY: Record<Time, { sky: string; turn: number }> = {
  morning: { sky: 'linear-gradient(#a9d3ee, #ffe1c4 72%, #ffc9a3)', turn: -17 }, afternoon: { sky: 'linear-gradient(#6fb1e2, #cfe8f7)', turn: 0 },
  evening: { sky: 'linear-gradient(#5b2a5e, #e0665a 62%, #ffb470)', turn: 17 }, night: { sky: 'linear-gradient(#0b1230, #263163)', turn: 180 },
}
/** Shows the time of day she likes working in, or the time it is now. */
function Window({ time }: { time: Time | null }) {
  const now = useMemo(() => partOfDay(new Date().getHours()), []), show = time ?? now
  return (
    <div className="absolute top-[34%] left-[7%] aspect-2/3 w-[19%] max-w-38 overflow-hidden rounded-t-full border-4 border-[#f3d9df]/85 shadow-[0_0_60px_rgb(255_220_200/0.12)] lg:top-[30%]">
      {(Object.keys(SKY) as Time[]).map((t) => <div key={t} className="absolute inset-0 transition-opacity duration-900" style={{ background: SKY[t].sky, opacity: t === show ? 1 : 0 }} />)}
      <div className="absolute inset-x-0 top-[22%] h-[130%] transition-[rotate] duration-1000 ease-out" style={{ rotate: `${SKY[show].turn}deg` }}>
        <span className="absolute top-0 left-1/2 aspect-square w-[34%] -translate-x-1/2 rounded-full bg-[#ffe9a8] shadow-[0_0_24px_6px_rgb(255_233_168/0.75)]" /><span className="absolute bottom-0 left-1/2 aspect-square w-[32%] -translate-x-1/2 rounded-full bg-[#f4f1e4] shadow-[0_0_18px_3px_rgb(244_241_228/0.5)]" />
      </div>
      <div className="absolute inset-0 transition-opacity duration-900" style={{ opacity: show === 'night' ? 1 : 0 }}>{[[24, 24], [70, 18], [62, 44], [30, 58], [78, 66], [46, 78]].map(([l, t]) => <i key={l} className="absolute size-[3px] rounded-full bg-white" style={{ left: `${l}%`, top: `${t}%` }} />)}</div>
      <span className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-[#f3d9df]/85" /><span className="absolute inset-x-0 top-[52%] h-[3px] bg-[#f3d9df]/85" />
    </div>
  )
}
function Bag({ hex }: { hex: string }) {
  const ref = useHangIn<HTMLDivElement>(0)
  return <div className="hang-in absolute top-[15.4%] right-[7%] w-[17%] max-w-30 sm:right-[9%]"><div ref={ref} data-sway="9" className="sway" style={{ transformOrigin: '50% 5%' }}><svg viewBox="0 0 120 170" className="w-full overflow-visible" aria-hidden><path d="M52 22a8 8 0 1 1 11 8c-3 1-3 3-3 6v8" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" /><path d="M36 86C36 34 84 34 84 86" fill="none" stroke={hex} strokeWidth="7" style={{ filter: 'brightness(0.8)' }} /><path d="M20 82h80l9 76q1 8-8 8H19q-9 0-8-8Z" fill={hex} stroke="#2a1019" strokeOpacity="0.3" style={{ transition: 'fill 0.4s' }} /><path d="M27 91h66" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" strokeDasharray="5 4" /></svg></div></div>
}
const BITS = Array.from({ length: 26 }, (_, i) => ({ left: (i * 37 + 9) % 100, wait: ((i * 53) % 90) / 100, spin: (i % 2 ? 1 : -1) * (180 + ((i * 71) % 260)), hex: ['#f5c330', '#f3d9df', '#dbe7f3', '#ffffff', '#ff9fb4'][i % 5], round: i % 3 !== 0 }))
/** Buttons and snipped threads, once, when it is all finished. */
const Snippets = () => <div className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden">{BITS.map((b, i) => <i key={i} className={cx('snippet absolute -top-6', b.round ? 'size-3.5 rounded-full shadow-[inset_0_0_0_3px_rgb(0_0_0/0.12)]' : 'h-6 w-0.75 rounded-full')} style={{ left: `${b.left}%`, background: b.hex, animationDelay: `${b.wait}s`, ['--spin' as string]: `${b.spin}deg` }} />)}</div>

export function Stage({ a, sewn }: { a: Answers; sewn: Sewn }) {
  return (
    <Wall className="sway-host z-10 max-lg:sticky max-lg:top-0 max-lg:[@media(max-height:560px)]:relative short:sticky! short:h-dvh" rail="top-[17%]">
      <Window time={a.time ?? null} />
      <div className="absolute inset-x-0 top-[13.4%] flex h-[82%] justify-center lg:top-[14.4%] lg:h-[78%]"><div className="hang-in h-full"><Garment a={a} sewn={sewn} /></div></div>
      {a.makes.includes('accessories') && <Bag hex={a.palette[1]?.hex ?? a.palette[0]?.hex ?? CALICO} />}
      {sewn.done && <Snippets />}
    </Wall>
  )
}

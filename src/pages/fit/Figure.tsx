import { cx } from '@/ui'

// Half outlines in a 240 x 560 box, mirrored around x = 120.
type P = readonly [number, number]
const BODY: P[] = [[128, 72], [129, 92], [140, 100], [162, 107], [160, 124], [154, 140], [153, 152], [148, 170], [145, 200], [151, 222], [158, 248], [157, 285], [148, 350], [143, 385], [145, 420], [139, 465], [134, 505], [137, 524], [143, 536], [127, 536], [125, 505], [127, 440], [128, 385], [125, 320], [120, 272]]
const ARM: P[] = [[158, 106], [171, 114], [176, 145], [182, 195], [191, 250], [198, 276], [193, 298], [184, 286], [182, 252], [171, 200], [161, 160], [154, 138]]
/** Smooth line through points (Catmull-Rom as beziers). */
function smooth(pts: P[], closed: boolean) {
  const at = (i: number) => (closed ? pts[(i + pts.length) % pts.length] : pts[Math.min(Math.max(i, 0), pts.length - 1)])
  let d = `M${pts[0].join(' ')}`
  for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], k = 0.155
    d += `C${[b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k, c[0] - (e[0] - b[0]) * k, c[1] - (e[1] - b[1]) * k, ...c].map((n) => n.toFixed(1)).join(' ')}`
  }
  return d + (closed ? 'Z' : '')
}
const flip = (pts: P[]): P[] => pts.map(([x, y]) => [240 - x, y] as const)
const TORSO = smooth([...BODY, ...flip(BODY).reverse()], true), ARMS = [smooth(ARM, true), smooth(flip(ARM), true)]
const around = (half: number, y: number, x = 120) => `M${x - half} ${y}Q${x} ${y + half * 0.28} ${x + half} ${y}`
/** Dimension line with end ticks. */
const down = (x: number, y1: number, y2: number) => `M${x - 5} ${y1}H${x + 5}M${x} ${y1}V${y2}M${x - 5} ${y2}H${x + 5}`

export const GUIDE: Record<string, { path: string; how: string }> = {
  bust: { path: around(33.5, 150), how: 'Around the fullest part, tape level across the back.' },
  underbust: { path: around(28.5, 170), how: 'Around the ribs, directly under the bust.' },
  waist: { path: around(25, 200), how: 'Around the narrowest part. Tie a ribbon there first to keep it level.' },
  high_hip: { path: around(31, 222), how: 'Around the top of the hip bones, about 10 cm below the waist.' },
  hip: { path: around(38, 247), how: 'Around the fullest part of the seat, feet together.' },
  shoulder: { path: 'M78 107Q120 96 162 107', how: 'Across the back, from one shoulder point to the other.' },
  back_width: { path: 'M85 130H155M85 125V135M155 125V135', how: 'Across the back between the armholes, halfway down them.' },
  nape_waist: { path: down(120, 92, 200), how: 'Down the back, from the bone at the base of the neck to the waist.' },
  shoulder_bust: { path: 'M140 100L137 152M133 151.500L141 152.500', how: 'From the neck end of the shoulder seam down to the bust point.' },
  arm_length: { path: 'M171 110L186 194L201 252M196 253L206 250', how: 'From the shoulder point over a slightly bent elbow to the wrist bone.' },
  upper_arm: { path: 'M63 151Q72 157 83 153', how: 'Around the fullest part of the upper arm, relaxed.' },
  wrist: { path: 'M48 252Q53 256 59 252', how: 'Around the wrist bone.' },
  neck: { path: around(10, 87), how: 'Around the base of the neck, with a finger inside the tape.' },
  waist_knee: { path: down(97, 200, 385), how: 'From the waist down the front to the middle of the knee.' },
  waist_floor: { path: `${down(218, 200, 536)}M148 200H210`, how: 'From the side waist straight down to the floor, without shoes.' },
  inseam: { path: down(120, 272, 536), how: 'Down the inside leg, from the crotch to the floor.' },
  crotch_depth: { path: down(134, 200, 272), how: 'Sitting on a flat chair, from the side waist to the seat.' },
  thigh: { path: 'M124 292Q140 300 156 292', how: 'Around the fullest part of one thigh.' },
  height: { path: `${down(20, 14, 536)}M28 14H100`, how: 'Standing straight against a wall, without shoes.' },
}

/** Front outline with every measurement drawn on it. The one being filled in turns into a tape. */
export function Figure({ filled, active, onPick, onLook, label, className }: { filled: (id: string) => boolean; active: string | null; onPick?: (id: string) => void; /** The line under the pointer, or null when it leaves. */ onLook?: (id: string | null) => void; label: string; className?: string }) {
  const ids = Object.keys(GUIDE)
  return (
    <svg viewBox="0 0 240 552" role="img" aria-label={label} className={className}>
      <g className="fill-surface stroke-ink-2" strokeWidth="1.6" strokeLinejoin="round">{ARMS.map((d) => <path key={d} d={d} />)}<path d={TORSO} /><path d="M120 14C107 14 102 26 103 40C104 56 112 72 120 72C128 72 136 56 137 40C138 26 133 14 120 14Z" /></g>
      <g fill="none" strokeLinecap="round">
        {ids.map((id, i) => filled(id) ? <path key={`${id}-on`} d={GUIDE[id].path} pathLength="1" strokeWidth="1.8" className="draw-in stroke-chalk" style={{ animationDelay: `${i * 35}ms` }} />
          : <path key={id} d={GUIDE[id].path} strokeWidth="1.8" strokeDasharray="1.500 4" className="fade-in stroke-line-strong" />)}
        {ids.map((id) => <g key={id} strokeDasharray="1" strokeDashoffset={id === active ? 0 : 1} className={cx('transition-[stroke-dashoffset,opacity] ease-out', id === active ? 'opacity-100 duration-[420ms,80ms]' : 'opacity-0 duration-[260ms,160ms]')}><path d={GUIDE[id].path} pathLength="1" strokeWidth="8.5" className="stroke-[#2a1019]" /><path d={GUIDE[id].path} pathLength="1" strokeWidth="6" className="stroke-tape" /></g>)}
        {onPick && ids.map((id) => <path key={id} d={GUIDE[id].path} strokeWidth="13" stroke="transparent" pointerEvents="stroke" className="cursor-pointer" onClick={() => onPick(id)} onMouseEnter={() => onLook?.(id)} onMouseLeave={() => onLook?.(null)} />)}
      </g>
    </svg>
  )
}

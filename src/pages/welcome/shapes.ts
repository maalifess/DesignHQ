// The garment that gets made during the welcome. Every cut has the same points, so one can turn into another.
export interface Cut {
  /** Half widths from the centre line, and heights from the top. */
  neck: number; dip: number; shoulder: number; slope: number
  sleeveX: number; sleeveY: number; cuff: number; armpit: number
  bust: number; waist: number; waistY: number; hip: number; hipY: number; hem: number; hemY: number; curve: number
}
export const CENTRE = 150, TOP = 62
const cut = (c: Partial<Cut>): Cut => ({ neck: 20, dip: 17, shoulder: 54, slope: 20, sleeveX: 88, sleeveY: 136, cuff: 26, armpit: 122, bust: 48, waist: 38, waistY: 192, hip: 60, hipY: 244, hem: 94, hemY: 356, curve: 12, ...c })
export const CUTS = {
  dress: cut({}),
  gown: cut({ neck: 27, dip: 26, shoulder: 45, slope: 13, sleeveX: 47, sleeveY: 80, cuff: 5, armpit: 116, bust: 45, waist: 34, waistY: 184, hip: 54, hipY: 228, hem: 122, hemY: 386, curve: 18 }),
  kurta: cut({ neck: 17, dip: 26, shoulder: 57, sleeveX: 106, sleeveY: 232, cuff: 22, armpit: 128, bust: 53, waist: 51, waistY: 200, hip: 60, hipY: 256, hem: 67, hemY: 362, curve: 6 }),
  jacket: cut({ neck: 21, dip: 58, shoulder: 67, slope: 17, sleeveX: 105, sleeveY: 246, cuff: 24, armpit: 130, bust: 58, waist: 52, waistY: 196, hip: 61, hipY: 238, hem: 64, hemY: 272, curve: 5 }),
  shirt: cut({ neck: 18, dip: 13, shoulder: 63, sleeveX: 100, sleeveY: 178, cuff: 30, armpit: 128, bust: 58, waist: 57, waistY: 196, hip: 60, hipY: 236, hem: 61, hemY: 276, curve: 12 }),
  knit: cut({ neck: 21, dip: 11, shoulder: 70, slope: 24, sleeveX: 117, sleeveY: 222, cuff: 30, armpit: 138, bust: 66, waist: 67, waistY: 200, hip: 66, hipY: 236, hem: 57, hemY: 264, curve: 3 }),
  street: cut({ neck: 19, dip: 13, shoulder: 76, slope: 24, sleeveX: 109, sleeveY: 162, cuff: 40, armpit: 134, bust: 69, waist: 70, waistY: 196, hip: 71, hipY: 240, hem: 71, hemY: 278, curve: 3 }),
} satisfies Record<string, Cut>
export type CutName = keyof typeof CUTS

export const blend = (a: Cut, b: Cut, t: number) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + (b[k as keyof Cut] - v) * t])) as unknown as Cut
const n = (v: number) => v.toFixed(1)

/** The outline, starting at the left of the neck and going round. */
export function outline(c: Cut): string {
  // How far the cuff leans, so the sleeve end is square to the arm.
  const run = c.sleeveX - c.shoulder, drop = c.sleeveY - (TOP + c.slope), long = Math.hypot(run, drop) || 1
  const cx = (drop / long) * c.cuff, cy = (run / long) * c.cuff
  const half = (s: 1 | -1) => {
    const x = (v: number) => n(CENTRE + s * v)
    return {
      neck: `${x(c.neck)} ${TOP}`, shoulder: `${x(c.shoulder)} ${n(TOP + c.slope)}`, sleeve: `${x(c.sleeveX)} ${n(c.sleeveY)}`,
      cuff: `${x(c.sleeveX - cx)} ${n(c.sleeveY + cy)}`, armpit: `${x(c.bust)} ${n(c.armpit)}`, waist: `${x(c.waist)} ${n(c.waistY)}`, hip: `${x(c.hip)} ${n(c.hipY)}`, hem: `${x(c.hem)} ${n(c.hemY)}`,
      bustDown: `${x(c.bust)} ${n(c.armpit + (c.waistY - c.armpit) * 0.45)}`, waistUp: `${x(c.waist)} ${n(c.waistY - (c.waistY - c.armpit) * 0.35)}`,
      waistDown: `${x(c.waist)} ${n(c.waistY + (c.hipY - c.waistY) * 0.4)}`, hipUp: `${x(c.hip - (c.hem - c.hip) * 0.12)} ${n(c.hipY - (c.hipY - c.waistY) * 0.35)}`,
      hipDown: `${x(c.hip + (c.hem - c.hip) * 0.3)} ${n(c.hipY + (c.hemY - c.hipY) * 0.35)}`, hemUp: `${x(c.hem - (c.hem - c.hip) * 0.12)} ${n(c.hemY - (c.hemY - c.hipY) * 0.25)}`,
      tip: `${x(c.shoulder + 5)} ${n(TOP + c.slope + 3)}`,
    }
  }
  const l = half(-1), r = half(1)
  return `M${l.neck} L${l.shoulder} Q${l.tip} ${l.sleeve} L${l.cuff} L${l.armpit} C${l.bustDown} ${l.waistUp} ${l.waist} C${l.waistDown} ${l.hipUp} ${l.hip} C${l.hipDown} ${l.hemUp} ${l.hem} `
    + `Q${CENTRE} ${n(c.hemY + c.curve * 2)} ${r.hem} C${r.hemUp} ${r.hipDown} ${r.hip} C${r.hipUp} ${r.waistDown} ${r.waist} C${r.waistUp} ${r.bustDown} ${r.armpit} L${r.cuff} L${r.sleeve} Q${r.tip} ${r.shoulder} L${r.neck} `
    + `Q${CENTRE} ${n(TOP + c.dip * 2)} ${l.neck} Z`
}

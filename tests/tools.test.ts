import { describe, expect, it } from 'vitest'
import { buttonSpacing, circleSkirt, convertLength, fabricLay, fraction, garmentPrice, gathers, GSM_PER_OZ, lineCents, parseAmount, pleats, shopLength, toCents, type LayPiece, type Result } from '../src/pages/tools/maths'
import { csv, csvCell, safeUrl } from '../src/pages/materials/calc'

const value = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.error); return r.value }
const piece = (w: number, h: number, quantity = 1, rotate = false, name = 'Piece'): LayPiece => ({ name, w, h, quantity, rotate })

describe('reading numbers', () => {
  it('accepts decimals, commas and fractions', () => {
    expect(parseAmount('25.5')).toBe(25.5); expect(parseAmount(' 25,5 ')).toBe(25.5); expect(parseAmount('25 1/2')).toBe(25.5)
    expect(parseAmount('3/8')).toBe(0.375); expect(parseAmount('.5')).toBe(0.5); expect(parseAmount('7')).toBe(7)
  })
  it('refuses everything else', () => { for (const t of ['', ' ', 'abc', '-4', '1/0', '1e9', '4 5', '1.2.3', 'Infinity']) expect(parseAmount(t)).toBeNaN() })
})

describe('circle skirt', () => {
  const base = { waist: 70, length: 60, seam: 1, hem: 2, fabricWidth: 150 }
  it('finds the waist radius for each fullness', () => {
    // 70 / 6.2831853 = 11.1408; three-quarter ÷0.75, half ÷0.5, quarter ÷0.25
    expect(value(circleSkirt({ ...base, fraction: 1 })).radius).toBeCloseTo(11.1408, 3)
    expect(value(circleSkirt({ ...base, fraction: 0.75 })).radius).toBeCloseTo(14.8545, 3)
    expect(value(circleSkirt({ ...base, fraction: 0.5 })).radius).toBeCloseTo(22.2817, 3)
    expect(value(circleSkirt({ ...base, fraction: 0.25 })).radius).toBeCloseTo(44.5634, 3)
  })
  it('adds allowances and picks a lay', () => {
    const full = value(circleSkirt({ ...base, fraction: 1 }))
    expect(full.waistCut).toBeCloseTo(10.1408, 3); expect(full.hemCut).toBeCloseTo(73.1408, 3)
    expect(full.hemRound).toBeCloseTo(446.991, 2) // 70 + 2π × 60
    expect(full.lay).toMatchObject({ pieces: 1, piece: 'whole' }); expect(full.lay!.fabricLength).toBeCloseTo(146.2817, 3)
    const narrow = value(circleSkirt({ ...base, fraction: 1, fabricWidth: 115 }))
    expect(narrow.lay).toMatchObject({ pieces: 2, piece: 'half' }); expect(narrow.lay!.fabricLength).toBeCloseTo(292.563, 2)
  })
  it('lays three-quarter, half and quarter skirts', () => {
    // hem cut 14.8545 + 62 = 76.8545, panel 77.8545, one per row on 115 cm
    expect(value(circleSkirt({ ...base, fraction: 0.75, fabricWidth: 115 })).lay!.fabricLength).toBeCloseTo(233.563, 2)
    // half: hem cut 84.2817. 150 is under 168.56, so it runs along the length
    expect(value(circleSkirt({ ...base, fraction: 0.5 })).lay!.fabricLength).toBeCloseTo(168.563, 2)
    expect(value(circleSkirt({ ...base, fraction: 0.5, fabricWidth: 170 })).lay!.fabricLength).toBeCloseTo(85.2817, 3)
    expect(value(circleSkirt({ ...base, fraction: 0.25 })).lay!.fabricLength).toBeCloseTo(107.5634, 3)
  })
  it('says when nothing fits, and the longest that would', () => {
    const r = value(circleSkirt({ ...base, fraction: 1, length: 100, fabricWidth: 90 }))
    expect(r.lay).toBeNull(); expect(r.longestThatFits).toBeCloseTo(75.859, 2) // 90 − 1 − 11.141 − 2
  })
  it('refuses nonsense', () => {
    for (const bad of [{ waist: 0 }, { waist: -5 }, { waist: NaN }, { length: 0 }, { seam: -1 }, { fabricWidth: 0 }, { waist: Infinity }, { waist: 5, seam: 1 }]) expect(circleSkirt({ ...base, fraction: 1, ...bad }).ok).toBe(false)
  })
})

describe('gathers and pleats', () => {
  it('works out gathered width and joins', () => {
    // 80 × 2.5 = 200 flat. Usable 140 − 3 = 137 → 2 widths → 200 + 2 × 3
    expect(value(gathers({ finished: 80, ratio: 2.5, seam: 1.5, fabricWidth: 140 }))).toEqual({ flat: 200, cut: 206, widths: 2 })
    expect(value(gathers({ finished: 50, ratio: 2, seam: 0, fabricWidth: 100 })).widths).toBe(1)
  })
  it('works out knife and box pleats', () => {
    // 72 wide, 12 pleats, 3 deep: knife 72 + 12×6 = 144; box 72 + 12×12 = 216
    expect(value(pleats({ finished: 72, kind: 'knife', count: 12, depth: 3, seam: 1.5 }))).toEqual({ spacing: 6, takeUp: 6, flat: 144, cut: 147, fullness: 2, overlap: false })
    expect(value(pleats({ finished: 72, kind: 'box', count: 12, depth: 3, seam: 0 }))).toEqual({ spacing: 6, takeUp: 12, flat: 216, cut: 216, fullness: 3, overlap: false })
    expect(value(pleats({ finished: 72, kind: 'box', count: 12, depth: 3.5, seam: 0 })).overlap).toBe(true)
  })
  it('refuses nonsense', () => {
    for (const bad of [{ count: 0 }, { count: 2.5 }, { count: 1e6 }, { depth: 0 }, { finished: -1 }, { finished: NaN }]) expect(pleats({ finished: 72, kind: 'knife', count: 12, depth: 3, seam: 1, ...bad }).ok).toBe(false)
    for (const bad of [{ ratio: 0.5 }, { ratio: 50 }, { finished: 0 }, { fabricWidth: 3 }]) expect(gathers({ finished: 80, ratio: 2, seam: 1.5, fabricWidth: 140, ...bad }).ok).toBe(false)
  })
})

describe('fabric lay', () => {
  it('puts pieces side by side, then in rows', () => {
    expect(value(fabricLay([piece(50, 70, 2)], 100, 0)).length).toBe(70)
    expect(value(fabricLay([piece(60, 70, 2)], 100, 0)).length).toBe(140)
    // Tallest first: 60×100 then the 40×30 pair stacks beside and below → 100 + 30
    const r = value(fabricLay([piece(40, 30, 2), piece(60, 100)], 100, 0))
    expect(r.length).toBe(130); expect(r.placed).toHaveLength(3)
  })
  it('turns pieces only when allowed', () => {
    expect(value(fabricLay([piece(100, 20, 2)], 100, 0)).length).toBe(40)
    expect(value(fabricLay([piece(20, 100, 5, true)], 100, 0)).length).toBe(100)
    expect(value(fabricLay([piece(20, 100, 1, true)], 100, 0)).length).toBe(20)
    expect(value(fabricLay([piece(20, 100, 1, false)], 100, 0)).length).toBe(100)
  })
  it('reports pieces that are too wide and still lays the rest', () => {
    const r = value(fabricLay([piece(160, 40, 1, false), piece(160, 40, 1, true), piece(50, 50)], 140, 0))
    expect(r.tooWide).toEqual([0]); expect(r.placed).toHaveLength(2); expect(r.length).toBe(160)
    expect(value(fabricLay([piece(200, 200, 1, true)], 140, 0))).toMatchObject({ placed: [], length: 0, buy: 0, tooWide: [0] })
  })
  it('never overlaps pieces or leaves the fabric', () => {
    const r = value(fabricLay([piece(33, 71, 7, true), piece(12, 90, 5), piece(58, 24, 6, true), piece(101, 18, 3)], 112, 4))
    expect(r.placed).toHaveLength(21)
    r.placed.forEach((a, i) => {
      expect(a.x + a.w).toBeLessThanOrEqual(112.0001); expect(a.y + a.h).toBeLessThanOrEqual(r.length + 0.0001)
      r.placed.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6).toBe(true))
    })
  })
  it('allows for shrinkage and shop lengths', () => {
    expect(value(fabricLay([piece(100, 95)], 100, 5)).buy).toBeCloseTo(100, 6) // 100 cm shrinks 5% to 95
    expect(shopLength(101, 'cm')).toBe(110); expect(shopLength(100, 'cm')).toBe(100); expect(shopLength(91.44, 'in')).toBeCloseTo(91.44, 6)
  })
  it('refuses nonsense', () => {
    for (const p of [piece(0, 10), piece(10, -1), piece(10, 10, 0), piece(10, 10, 1.5), piece(NaN, 1), piece(1, 1, 5000)]) expect(fabricLay([p], 140, 0).ok).toBe(false)
    expect(fabricLay([], 140, 0).ok).toBe(false); expect(fabricLay([piece(1, 1)], 0, 0).ok).toBe(false); expect(fabricLay([piece(1, 1)], 140, 100).ok).toBe(false)
  })
})

describe('money', () => {
  it('avoids floating-point drift', () => {
    expect(lineCents(3, 0.1)).toBe(30); expect(lineCents(1.005, 100)).toBe(10050); expect(toCents(1.005)).toBe(101); expect(toCents(4.35)).toBe(435)
    expect([0.1, 0.2].reduce((s, n) => s + lineCents(1, n), 0)).toBe(30); expect(lineCents(2.5, 1850)).toBe(462500); expect(lineCents(NaN, 5)).toBe(0)
  })
  it('prices a garment', () => {
    // 3000 + 10 × 500 = 8000; +10% = 8800; +25% = 11000; ×2 = 22000
    expect(value(garmentPrice({ materials: 3000, hours: 10, rate: 500, overheads: 10, profit: 25, retailTimes: 2, garments: 1 }))).toEqual({ materials: 300000, labour: 500000, overheads: 80000, cost: 880000, profit: 220000, wholesale: 1100000, retail: 2200000 })
    expect(value(garmentPrice({ materials: 3000, hours: 10, rate: 500, overheads: 10, profit: 25, retailTimes: 2, garments: 4 })).cost).toBe(220000)
    expect(value(garmentPrice({ materials: 0, hours: 0, rate: 0, overheads: 0, profit: 0, retailTimes: 1, garments: 1 })).retail).toBe(0)
  })
  it('refuses nonsense', () => { for (const bad of [{ materials: -1 }, { hours: NaN }, { profit: -5 }, { retailTimes: 0 }, { garments: 0 }, { garments: 1.5 }, { rate: Infinity }]) expect(garmentPrice({ materials: 1, hours: 1, rate: 1, overheads: 0, profit: 0, retailTimes: 2, garments: 1, ...bad }).ok).toBe(false) })
})

describe('converter', () => {
  it('converts lengths', () => {
    expect(convertLength(1, 'yd', 'm')).toBeCloseTo(0.9144, 10); expect(convertLength(10, 'in', 'cm')).toBeCloseTo(25.4, 10)
    expect(convertLength(1, 'm', 'mm')).toBeCloseTo(1000, 8); expect(convertLength(36, 'in', 'yd')).toBeCloseTo(1, 10)
  })
  it('writes inch fractions', () => {
    expect(fraction(11.5)).toBe('11 1/2'); expect(fraction(0.375)).toBe('3/8'); expect(fraction(2)).toBe('2'); expect(fraction(0.9999)).toBe('1')
    expect(fraction(5.0625)).toBe('5 1/16'); expect(fraction(0)).toBe('0'); expect(fraction(NaN)).toBe('')
  })
  it('converts fabric weight', () => { expect(GSM_PER_OZ).toBeCloseTo(33.9057, 4); expect(150 / GSM_PER_OZ).toBeCloseTo(4.424, 3) })
})

describe('buttons', () => {
  it('spaces them evenly', () => {
    expect(value(buttonSpacing({ opening: 60, first: 2, last: 8, count: 6 }))).toEqual({ spacing: 10, positions: [2, 12, 22, 32, 42, 52] })
    expect(value(buttonSpacing({ opening: 60, first: 2, last: 8, count: 1 })).positions).toEqual([2])
  })
  it('refuses nonsense', () => { for (const bad of [{ opening: 0 }, { first: 40, last: 40 }, { count: 0 }, { count: 3.5 }, { first: -1 }, { count: 999 }, { first: 30, last: 30 }]) expect(buttonSpacing({ opening: 60, first: 2, last: 8, count: 6, ...bad }).ok).toBe(false) })
})

describe('materials export and links', () => {
  it('escapes and guards spreadsheet cells', () => {
    expect(csvCell('plain')).toBe('plain'); expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('6" zip')).toBe('"6"" zip"'); expect(csvCell('two\nlines')).toBe('"two\nlines"')
    for (const c of ['=', '+', '-', '@']) expect(csvCell(`${c}SUM(A1)`)).toBe(`'${c}SUM(A1)`)
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`); expect(csvCell('  =1+1')).toBe("'  =1+1"); expect(csvCell(-3)).toBe('-3'); expect(csvCell(null)).toBe('')
    expect(csv([['a', 1], ['b', 2]])).toBe('a,1\r\nb,2\r\n')
  })
  it('only allows web links', () => {
    expect(safeUrl('https://shop.example/x')).toBe('https://shop.example/x'); expect(safeUrl('shop.example/x')).toBe('https://shop.example/x')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://a.b', 'not a link', '', null]) expect(safeUrl(bad)).toBeNull()
  })
})

describe('amounts typed with commas', () => {
  it('reads thousands and decimal commas for what they are', () => {
    expect(['1,500', '12,500', '1,50,000', '1,234,567.5', '25,5', '0,125', '2,5'].map(parseAmount)).toEqual([1500, 12500, 150000, 1234567.5, 25.5, 0.125, 2.5])
  })
})

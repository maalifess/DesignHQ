process.env.TZ = 'America/New_York' // a zone with clock changes, so the local-time cases mean something
import { describe, expect, it } from 'vitest'
import { buildCsv, buildIcs, csvCell, dueGroup, escapeIcs, foldIcs, isDay, monthGrid, repeatWeekly, shiftDay, shiftMonth, splitByDay, startOfWeek } from '../src/pages/planner/calendar'

const at = (...a: [number, number, number, number?, number?]) => new Date(...(a as [number, number, number])).getTime()
const H = 3_600_000

describe('days and months', () => {
  it('steps over clock changes, leap days and year ends', () => {
    expect(shiftDay('2026-03-07', 1)).toBe('2026-03-08')
    expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09')
    expect(shiftDay('2026-11-01', 1)).toBe('2026-11-02')
    expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29')
    expect(shiftDay('2027-02-28', 1)).toBe('2027-03-01')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2027-01-01', -1)).toBe('2026-12-31')
  })
  it('keeps the day of the month, or the last one', () => {
    expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28')
    expect(shiftMonth('2028-01-31', 1)).toBe('2028-02-29')
    expect(shiftMonth('2026-12-15', 1)).toBe('2027-01-15')
    expect(shiftMonth('2027-01-15', -1)).toBe('2026-12-15')
    expect(shiftMonth('2028-02-29', 12)).toBe('2029-02-28')
  })
  it('rejects impossible days', () => {
    expect(isDay('2027-02-29')).toBe(false); expect(isDay('2028-02-29')).toBe(true)
    expect(isDay('nonsense')).toBe(false); expect(isDay('2027-13-01')).toBe(false); expect(isDay(null)).toBe(false)
  })
  it('starts weeks on Monday or Sunday', () => {
    expect(startOfWeek('2027-01-03', 1)).toBe('2026-12-28')
    expect(startOfWeek('2027-01-03', 0)).toBe('2027-01-03')
  })
  it('lays out every month as unbroken whole weeks, each day once', () => {
    for (const ws of [0, 1]) for (let y = 2023; y <= 2030; y++) for (let m = 1; m <= 12; m++) {
      const key = `${y}-${String(m).padStart(2, '0')}`, flat = monthGrid(`${key}-15`, ws).flat()
      const inMonth = flat.filter((d) => d.startsWith(key))
      expect(inMonth.length).toBe(new Date(y, m, 0).getDate())
      expect(flat.length % 7).toBe(0); expect(flat.length).toBeLessThanOrEqual(42)
      flat.slice(1).forEach((d, i) => expect(d).toBe(shiftDay(flat[i], 1)))
      expect(startOfWeek(flat[0], ws)).toBe(flat[0])
      expect(flat.indexOf(inMonth[0])).toBeLessThan(7); expect(flat.length - 1 - flat.lastIndexOf(inMonth.at(-1)!)).toBeLessThan(7)
    }
    expect(monthGrid('2027-02-01', 1)).toHaveLength(4)
    expect(monthGrid('2027-05-01', 1)).toHaveLength(6)
  })
  it('repeats weekly across a year end and a clock change, up to 30', () => {
    expect(repeatWeekly('2026-12-21', 3)).toEqual(['2026-12-21', '2026-12-28', '2027-01-04'])
    expect(repeatWeekly('2026-03-01', 2)).toEqual(['2026-03-01', '2026-03-08'])
    expect(repeatWeekly('2026-03-01', 99)).toHaveLength(30)
    expect(repeatWeekly('2026-03-01', NaN)).toHaveLength(1); expect(repeatWeekly('2026-03-01', -4)).toHaveLength(1)
  })
  it('sorts due dates into groups', () => {
    const g = (d: string | null) => dueGroup(d, '2026-12-30')
    expect([g(null), g('2026-12-29'), g('2026-12-30'), g('2027-01-06'), g('2027-01-07')]).toEqual(['none', 'late', 'today', 'week', 'later'])
  })
})

describe('splitting time at midnight', () => {
  it('leaves a same-day entry whole', () => expect(splitByDay(at(2027, 0, 5, 9), at(2027, 0, 5, 11, 30))).toEqual([{ day: '2027-01-05', ms: 2.5 * H }]))
  it('cuts one that crosses into the new year', () => expect(splitByDay(at(2026, 11, 31, 22), at(2027, 0, 1, 1))).toEqual([{ day: '2026-12-31', ms: 2 * H }, { day: '2027-01-01', ms: H }]))
  it('counts real hours on clock-change days', () => {
    expect(new Date(2026, 2, 8).getTimezoneOffset()).toBe(300) // proves the zone took effect
    expect(splitByDay(at(2026, 2, 8), at(2026, 2, 9))).toEqual([{ day: '2026-03-08', ms: 23 * H }])
    expect(splitByDay(at(2026, 10, 1), at(2026, 10, 2))).toEqual([{ day: '2026-11-01', ms: 25 * H }])
  })
  it('gives nothing for empty, reversed or invalid spans', () => {
    const t = at(2027, 0, 5, 9)
    expect(splitByDay(t, t)).toEqual([]); expect(splitByDay(t, t - 1)).toEqual([]); expect(splitByDay(NaN, t)).toEqual([])
  })
})

describe('csv', () => {
  it('quotes and disarms formulas', () => {
    expect(csvCell('a, "b"\nc')).toBe('"a, ""b""\nc"')
    for (const s of ['=1+1', '+1', '-1', '@x']) expect(csvCell(s)).toBe(`'${s}`)
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`)
    expect(csvCell(-3)).toBe('-3'); expect(csvCell(NaN)).toBe('')
    expect(buildCsv([['a', 1], ['b', 2]])).toBe('a,1\r\nb,2\r\n')
  })
})

describe('ics', () => {
  const now = new Date(Date.UTC(2026, 11, 27, 8, 5, 9))
  it('writes all-day and timed events', () => {
    const out = buildIcs([{ id: '1', title: 'Final review', day: '2026-12-31' }, { id: '2', title: 'Late show', day: '2026-12-31', time: '23:30:00' }], now)
    expect(out).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n')
    expect(out).toContain('DTSTART:20261231T233000\r\nDTEND:20270101T003000\r\n')
    expect(out).toContain('DTSTAMP:20261227T080509Z')
    expect(out.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
    expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true); expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })
  it('escapes text', () => expect(escapeIcs('a\\b; c, d\r\ne')).toBe('a\\\\b\\; c\\, d\\ne'))
  it('folds at 75 octets without splitting a character', () => {
    const line = `SUMMARY:${'é✂️👗 lining '.repeat(20)}`, folded = foldIcs(line)
    for (const l of folded.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    expect(folded.replaceAll('\r\n ', '')).toBe(line)
    expect(foldIcs('x'.repeat(75))).toBe('x'.repeat(75)); expect(foldIcs('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`)
  })
})

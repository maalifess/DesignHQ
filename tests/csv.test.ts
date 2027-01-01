import { describe, expect, it } from 'vitest'
import { csv, csvCell } from '../src/lib/csv'

describe('spreadsheet files', () => {
  it('quotes only what needs it', () => {
    expect(csvCell('plain')).toBe('plain'); expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('6" zip')).toBe('"6"" zip"'); expect(csvCell('two\nlines')).toBe('"two\nlines"')
    expect(csvCell('a, "b"\nc')).toBe('"a, ""b""\nc"')
  })
  it('never lets a spreadsheet run what somebody typed', () => {
    for (const c of ['=', '+', '-', '@']) for (const s of [`${c}SUM(A1)`, `  ${c}1`, `\n${c}1`]) expect(csvCell(s).replace(/^"/, '')[0], s).toBe("'")
    for (const s of ['\tx', '\rx']) expect(csvCell(s).replace(/^"/, '')[0]).toBe("'")
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`); expect(csvCell('a=b')).toBe('a=b')
  })
  it('leaves numbers as numbers, and nothing as nothing', () => {
    expect(csvCell(-3)).toBe('-3'); expect(csvCell(0)).toBe('0'); expect(csvCell(NaN)).toBe(''); expect(csvCell(null)).toBe(''); expect(csvCell(undefined)).toBe('')
  })
  it('ends every line', () => { expect(csv([['a', 1], ['b', null]])).toBe('a,1\r\nb,\r\n') })
})

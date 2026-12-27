import { describe, expect, it } from 'vitest'
import type { SizeChart } from '../src/lib/types'
import { compare, editable, editableCm, fraction, parseMeasure, parseNumber, showCm, showDifference } from '../src/pages/fit/measure'
import { addSize, chartCsv, closestSize, convertChart, easeFor, grade, matchBody, nextNumber, nextSizeName, pdfText, rebase, removeSize, renameSize, safeChart, safePieces, totalCut, withTemplate } from '../src/pages/pattern/grade'

const chart: SizeChart = { unit: 'cm', sizes: ['8', '10', '12', '14'], base: '10', rows: [{ name: 'Bust', base: 88, step: 4 }, { name: 'Waist', base: 70, step: 4 }] }

describe('reading measurements', () => {
  it('accepts decimals and fractions', () => {
    for (const s of ['25.25', '25,25', '25 1/4', '25-1/4', '25¼', ' 25  1/4 ']) expect(parseNumber(s)).toBe(25.25)
    expect(parseNumber('1/8')).toBe(0.125)
    expect(parseNumber('-1 1/2')).toBe(-1.5)
    for (const s of ['', 'abc', '25 1/', '1/0', '1.2.3', '25 1', 'Infinity', '1e3']) expect(parseNumber(s)).toBeNull()
  })
  it('stores cm whatever the unit', () => {
    expect(parseMeasure('25 1/4', 'in')).toEqual({ ok: true, cm: 64.135 })
    expect(parseMeasure('25 1/4"', 'cm')).toEqual({ ok: true, cm: 64.135 })
    expect(parseMeasure('64 cm', 'in')).toEqual({ ok: true, cm: 64 })
    expect(parseMeasure('', 'in')).toEqual({ ok: true, cm: null })
    for (const s of ['0', '-4', '880', 'tall']) expect(parseMeasure(s, 'cm').ok).toBe(false)
  })
  it('shows them back without drift', () => {
    expect(editableCm(64.135, 'in')).toBe('25 1/4')
    expect(editableCm(88, 'in')).toBe('34.65')
    expect(editable(-1.5, 'in')).toBe('-1 1/2')
    for (let e = 1; e < 400; e++) { const p = parseMeasure(fraction(e / 8), 'in'); expect(p.ok && editableCm(p.cm!, 'in')).toBe(fraction(e / 8)) }
    expect(showCm(64.135, 'in')).toBe('25 1/4"')
    expect(fraction(24.99)).toBe('25')
    expect(showDifference(-3.81, 'in')).toBe('−1 1/2"')
    expect(showDifference(4, 'cm')).toBe('+4 cm')
    expect(showDifference(0.01, 'in')).toBe('Same')
    expect(showDifference(-0.01, 'cm')).toBe('Same')
  })
  it('compares two people', () => expect(compare({ bust: 88, waist: 70 }, { bust: 84.5, hip: 92 }, ['bust', 'waist', 'hip', 'neck'])).toEqual([
    { id: 'bust', a: 88, b: 84.5, diff: -3.5 }, { id: 'waist', a: 70, b: null, diff: null }, { id: 'hip', a: null, b: 92, diff: null }]))
})

describe('grading', () => {
  it('steps out from the base', () => expect(grade(chart)).toEqual([[84, 88, 92, 96], [66, 70, 74, 78]]))
  it('does not show floating point noise', () => expect(grade({ ...chart, sizes: ['a', 'b', 'c', 'd'], base: 'a', rows: [{ name: 'x', base: 0.1, step: 0.1 }] })[0]).toEqual([0.1, 0.2, 0.3, 0.4]))
  it('keeps the table when the base moves or goes', () => {
    expect(grade(rebase(chart, '14'))).toEqual(grade(chart))
    const cut = removeSize(chart, 1)
    expect(cut.sizes).toEqual(['8', '12', '14']); expect(cut.base).toBe('12'); expect(cut.rows[0].base).toBe(92)
    const last = removeSize({ ...chart, base: '14', rows: [{ name: 'Bust', base: 96, step: 4 }] }, 3)
    expect(last.base).toBe('12'); expect(last.rows[0].base).toBe(92)
    const one = { ...chart, sizes: ['M'], base: 'M' }
    expect(removeSize(one, 0)).toBe(one)
  })
  it('names sizes', () => {
    expect(nextSizeName(['8', '10'], 'end')).toBe('12'); expect(nextSizeName(['8', '10'], 'start')).toBe('6')
    expect(nextSizeName(['S', 'M', 'L'], 'end')).toBe('XL'); expect(nextSizeName(['S', 'M'], 'start')).toBe('XS')
    expect(nextSizeName(['0', '2'], 'start')).toBe('Size 3'); expect(nextSizeName(['Petite'], 'end')).toBe('Size 2')
    expect(grade(addSize(chart, 'start'))[0]).toEqual([80, 84, 88, 92, 96])
    expect(renameSize(chart, 1, ' M ')?.base).toBe('M')
    expect(renameSize(chart, 1, '12')).toBeNull(); expect(renameSize(chart, 1, ' ')).toBeNull()
  })
  it('converts units there and back exactly', () => {
    const inches = convertChart(chart, 'in')
    expect(inches.rows[0].base).toBe(34.646); expect(convertChart(inches, 'cm')).toEqual(chart)
    for (let v = 0.1; v < 200; v += 0.37) { const c = { ...chart, rows: [{ name: 'x', base: Number(v.toFixed(2)), step: 0.4 }] }; expect(convertChart(convertChart(c, 'in'), 'cm')).toEqual(c) }
  })
  it('repairs broken charts', () => {
    expect(safeChart(null)).toBeNull()
    expect(safeChart({ sizes: ['', 'M', 'M'], base: 'Z', rows: [{ name: 'Bust', base: 'x', step: null }, null] })).toEqual({ unit: 'cm', sizes: ['M'], base: 'M', rows: [{ name: 'Bust', base: 0, step: 0 }] })
    expect(safeChart({})?.sizes).toEqual(['One size'])
  })
  it('adds only missing template rows', () => {
    expect(withTemplate(chart, 'Skirt', 'cm').rows.map((r) => r.name)).toEqual(['Bust', 'Waist', 'High hip', 'Hip', 'Waist to knee'])
    expect(withTemplate(null, 'Sleeve', 'in').rows[0].base).toBeCloseTo(29 / 2.54, 3)
  })
  it('writes safe CSV', () => {
    const csv = chartCsv({ ...chart, rows: [{ name: '=SUM(A1), "x"', base: 88, step: -4 }, { name: '@me', base: 1, step: 0 }, { name: ' -1', base: 1, step: 0 }] }).split('\r\n')
    expect(csv[0]).toBe('Measurement (cm),Step,8,10 (base),12,14')
    expect(csv[1]).toBe(`"'=SUM(A1), ""x""",-4,92,88,84,80`)
    expect(csv[2].startsWith("'@me,")).toBe(true); expect(csv[3].startsWith("' -1,")).toBe(true)
  })
})

describe('pieces, numbers and fitting', () => {
  it('counts pieces', () => expect(totalCut(safePieces([{ name: 'Front', cut: 1, onFold: true }, { name: 'Sleeve', cut: 2 }, { name: 'Odd', cut: 'x' }]))).toBe(4))
  it('finds the next number', () => { expect(nextNumber([])).toBe('P-001'); expect(nextNumber(['P-002', 'p009', null, 'V1234', 'P-1.5'])).toBe('P-010') })
  it('matches row names sensibly', () => {
    expect(['Bust', 'Chest', 'Full bust circumference', 'Hips', 'High hip', 'Sleeve length', 'Under-bust', 'Bicep (relaxed)'].map(matchBody)).toEqual(['bust', 'bust', 'bust', 'hip', 'high_hip', 'arm_length', 'underbust', 'upper_arm'])
    expect(['Waist dart', 'Waist to hip', 'Hem width', ''].map(matchBody)).toEqual([null, null, null, null])
  })
  it('suggests a size and shows ease', () => {
    const match = chart.rows.map((r) => matchBody(r.name))
    expect(closestSize(chart, { bust: 91, waist: 75 }, match)).toBe(2)
    expect(easeFor(chart, 2, { bust: 91 }, match)).toEqual([1, null])
    expect(easeFor(convertChart(chart, 'in'), 1, { bust: 88 }, match)[0]).toBeCloseTo(0, 2)
    expect(closestSize(chart, { bust: 90 }, match)).toBe(2)
    expect(closestSize(chart, {}, match)).toBeNull()
  })
  it('cleans PDF text', () => {
    expect(pdfText('Café “A” – 25⅛')).toEqual({ text: 'Café "A" - 25 1/8', lost: 0 })
    expect(pdfText('Łódź').text).toBe('?ódz'); expect(pdfText('قمیض').lost).toBe(4)
  })
})

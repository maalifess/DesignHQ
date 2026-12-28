import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Printer, Scissors, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { plural } from '@/lib/format'
import { calm, fadeAway, useCount } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { Pattern, PatternPiece } from '@/lib/types'
import { Struck } from '@/pages/collection/moving'
import { Button, cx, EmptyState, IconButton, Segmented } from '@/ui'
import { cutCount, safePieces, totalCut } from './grade'
import { NumberBox } from './parts'
import type { Autosave } from './useAutosave'

const COLS = 'lg:grid lg:grid-cols-[1.75rem_minmax(0,1.3fr)_4.5rem_6rem_minmax(0,1fr)_minmax(0,1.5fr)_7.5rem] lg:items-center lg:gap-2.5'
/** Rows are known by their place, so when what they hold changes places each one starts from where it was and slides home. */
const slide = (row: HTMLElement | undefined, from: number) => { if (row && from && !calm()) row.animate([{ translate: `0 ${from}px` }, { translate: '0 0' }], { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }) }
export function PiecesTab({ auto }: { auto: Autosave<'patterns'> }) {
  const { view: p, edit } = auto
  const pieces = useMemo(() => safePieces(p.pieces_list), [p.pieces_list])
  const [mode, setMode] = useState<'edit' | 'cut'>('edit')
  const list = useRef<HTMLOListElement>(null), rowsNow = () => [...(list.current?.children ?? [])] as HTMLElement[]
  const counted = Math.round(useCount(totalCut(pieces), 450))
  const change = (fn: (now: PatternPiece[]) => PatternPiece[]) => edit((now) => ({ pieces_list: fn(safePieces(now.pieces_list)) }))
  const patch = (i: number, part: Partial<PatternPiece>) => change((l) => l.map((x, n) => (n === i ? { ...x, ...part } : x)))
  const focusName = (i: number) => requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>('input[data-name]')[i]?.focus())
  const add = () => { change((l) => [...l, { name: '', cut: 1, onFold: false, fabric: 'Main', notes: '' }]); focusName(pieces.length) }
  const move = (i: number, by: 1 | -1) => {
    const rows = rowsNow(), a = rows[i].offsetTop, b = rows[i + by].offsetTop
    change((l) => { const next = [...l]; [next[i], next[i + by]] = [next[i + by], next[i]]; return next })
    requestAnimationFrame(() => { slide(rows[i + by], a - rows[i + by].offsetTop); slide(rows[i], b - rows[i].offsetTop) })
  }
  const remove = (i: number) => {
    const gone = pieces[i], rows = rowsNow(), gap = rows[i].offsetHeight
    fadeAway(rows[i], 'item')
    requestAnimationFrame(() => rows.slice(i, -1).forEach((r) => slide(r, gap)))
    change((l) => l.filter((_, n) => n !== i))
    toast.ok(`Removed ${gone.name ? `"${gone.name}"` : 'the piece'}`, { label: 'Undo', run: () => change((l) => [...l.slice(0, i), gone, ...l.slice(i)]) })
  }

  if (!pieces.length) return <EmptyState icon={Scissors} title="No pieces listed yet" action={<Button variant="primary" icon={Plus} onClick={add}>Add piece</Button>}>List every piece with how many to cut. It becomes a checklist for the cutting table.</EmptyState>
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <p><span className="text-2xl font-extrabold tabular-nums">{counted}</span> {totalCut(pieces) === 1 ? 'piece' : 'pieces'} to cut, from {plural(pieces.length, 'pattern piece')}</p>
        <Segmented label="View" value={mode} onChange={setMode} options={[{ value: 'edit', label: 'Edit list', icon: Pencil }, { value: 'cut', label: 'Cutting checklist', icon: ListChecks }]} />
      </div>
      <div key={mode} className="enter">{mode === 'cut' ? <Checklist pattern={p} pieces={pieces} /> : <>
        <div aria-hidden className={cx('hidden px-4 pb-1.5 text-sm font-semibold text-ink-2', COLS)}><span /><span>Piece</span><span>Cut</span><span>On fold</span><span>Fabric</span><span>Notes</span></div>
        <ol ref={list} className="relative divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
          {pieces.map((x, i) => { const who = x.name || `piece ${i + 1}`; return (
            <li key={i} className={cx('enter grid bg-surface grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2.5 px-4 py-3', COLS)}>
              <span aria-hidden className="hidden text-ink-2 tabular-nums lg:block">{i + 1}</span>
              <input data-name aria-label={`Name of piece ${i + 1}`} value={x.name} placeholder="Front bodice" maxLength={120} onChange={(e) => patch(i, { name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === pieces.length - 1) add(); else focusName(i + 1) } }} className="control col-span-3 font-semibold lg:col-span-1" />
              <NumberBox aria-label={`How many to cut of ${who}`} value={cutCount(x.cut)} onChange={(cut) => patch(i, { cut })} min={1} max={99} whole />
              <label className="flex min-h-10.5 items-center gap-2"><input type="checkbox" checked={x.onFold} onChange={(e) => patch(i, { onFold: e.target.checked })} aria-label={`Cut ${who} on the fold`} className="size-5 accent-wine" /><span className="lg:sr-only">On fold</span></label>
              <input aria-label={`Fabric for ${who}`} value={x.fabric} placeholder="Main" maxLength={120} onChange={(e) => patch(i, { fabric: e.target.value })} className="control" />
              <input aria-label={`Notes for ${who}`} value={x.notes} placeholder="Notes" maxLength={500} onChange={(e) => patch(i, { notes: e.target.value })} className="control col-span-3 lg:col-span-1" />
              <div className="col-span-3 flex justify-end lg:col-span-1"><IconButton icon={ArrowUp} label={`Move ${who} up`} disabled={!i} onClick={() => move(i, -1)} /><IconButton icon={ArrowDown} label={`Move ${who} down`} disabled={i === pieces.length - 1} onClick={() => move(i, 1)} /><IconButton icon={Trash2} label={`Remove ${who}`} onClick={() => remove(i)} /></div>
            </li>) })}
        </ol>
        <Button icon={Plus} className="mt-4" onClick={add}>Add piece</Button>
      </>}</div>
    </div>
  )
}

/** Same-named pieces are told apart by their order, so ticks survive reordering the rest. */
const tickKeys = (pieces: PatternPiece[]) => { const seen = new Map<string, number>(); return pieces.map((x) => { const k = `${x.name}|${x.fabric}`, n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return `${k}|${n}` }) }
function useTicks(id: string) {
  const key = `atelier-cut-${id}`
  const [ticks, setTicks] = useState<string[]>(() => { try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } })
  useEffect(() => { try { if (ticks.length) localStorage.setItem(key, JSON.stringify(ticks)); else localStorage.removeItem(key) } catch { /* private window: ticks last until she leaves */ } }, [key, ticks])
  return [ticks, setTicks] as const
}
function Checklist({ pattern: p, pieces }: { pattern: Pattern; pieces: PatternPiece[] }) {
  const [ticks, setTicks] = useTicks(p.id)
  const keys = tickKeys(pieces), done = keys.filter((k) => ticks.includes(k)).length
  return (
    <section aria-label="Cutting checklist" className="rounded-2xl border border-line bg-surface p-5 text-ink shadow-soft sm:p-7 print:shadow-none print:border-0 print:p-0 print:[color-scheme:light] print:[--ink-2:#444] print:[--ink:#000] print:[--line-strong:#666] print:[--line:#bbb] print:[--surface:#fff]">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b-2 border-ink pb-3">
        <div className="min-w-0"><h2 className="font-display text-2xl font-bold break-words">{p.pattern_no ? `${p.pattern_no} ${p.title}` : p.title}</h2><p className="text-ink-2">{plural(totalCut(pieces), 'piece')} to cut. Seam allowance {Number(p.seam_allowance_mm) || 0} mm.{p.fabric ? ` ${p.fabric}.` : ''}</p></div>
        <div className="no-print flex flex-wrap items-center gap-2"><span role="status" className="mr-1 font-semibold tabular-nums"><span key={done} className="pop-in inline-block">{done}</span> of {pieces.length} cut</span>{done > 0 && <Button variant="ghost" className="fade-in" onClick={() => setTicks([])}>Clear ticks</Button>}<Button icon={Printer} onClick={() => window.print()}>Print checklist</Button></div>
      </header>
      <ul>{pieces.map((x, i) => { const on = ticks.includes(keys[i]); return (
        <li key={keys[i]} className="break-inside-avoid border-b border-line last:border-0">
          <label className="flex min-h-13 cursor-pointer items-start gap-3.5 py-3">
            <input type="checkbox" checked={on} onChange={() => setTicks((t) => (on ? t.filter((k) => k !== keys[i]) : [...t, keys[i]]))} className="mt-0.5 size-6 shrink-0 accent-wine" />
            <span className="min-w-0 flex-1"><span className={cx('block text-lg leading-snug font-semibold break-words transition-colors duration-300', on && 'text-ink-2 print:text-ink')}><Struck done={on}>{x.name || `Piece ${i + 1}`}</Struck></span>{x.notes && <span className="block break-words text-ink-2">{x.notes}</span>}</span>
            <span className="shrink-0 text-right"><span className="block text-lg leading-snug font-bold tabular-nums">Cut {cutCount(x.cut)}{x.onFold ? ' on fold' : ''}</span>{x.fabric && <span className="block max-w-36 truncate text-ink-2">{x.fabric}</span>}</span>
          </label>
        </li>) })}</ul>
    </section>
  )
}

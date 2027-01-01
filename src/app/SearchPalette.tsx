import { CornerDownLeft, Search } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLooks, useProjectMap, useRows } from '@/lib/db'
import { fadeAway, Pill } from '@/lib/motion'
import { cx, type Icon } from '@/ui'
import { ALL_NAV } from './navItems'

interface Hit { key: string; title: string; sub: string; to: string; icon: Icon; hay: string }
const icon = (to: string) => ALL_NAV.find((n) => n.to === to)!.icon
function useHits(): Hit[] {
  const names = useProjectMap()
  const projects = useRows('projects').rows, sketches = useRows('sketches').rows, boards = useRows('moodboards').rows, patterns = useRows('patterns').rows
  const notes = useRows('notes').rows, tasks = useRows('tasks').rows, events = useRows('deadlines').rows, materials = useRows('materials').rows, fits = useRows('fit_profiles').rows, looks = useLooks().rows
  return useMemo(() => {
    const hit = (kind: string, base: string, id: string, title: string, to: string, projectId: string | null, extra = ''): Hit => { const p = names.get(projectId ?? '')?.title; return { key: `${kind}${id}`, title: title || 'Untitled', sub: p ? `${kind} in ${p}` : kind, to, icon: icon(base), hay: `${title} ${kind} ${p ?? ''} ${extra}`.toLowerCase() } }
    return [
      ...ALL_NAV.map((n) => ({ key: n.to, title: n.label, sub: 'Go to page', to: n.to, icon: n.icon, hay: n.label.toLowerCase() })),
      ...projects.map((p) => hit('Collection', '/collections', p.id, p.title, `/collections/${p.id}`, null, `${p.season} ${p.category} ${p.code}`)),
      ...looks.map((l) => hit('Look', '/collections', l.id, l.name, `/collections/${l.project_id}?tab=lineup`, l.project_id, `${l.garment_type} ${l.fabric}`)),
      ...sketches.map((s) => hit('Sketch', '/sketchbook', s.id, s.title, `/sketchbook/${s.id}`, s.project_id, s.garment_type ?? '')),
      ...boards.map((b) => hit('Mood board', '/boards', b.id, b.title, `/boards/${b.id}`, b.project_id)),
      ...patterns.map((p) => hit('Pattern', '/patterns', p.id, p.title, `/patterns/${p.id}`, p.project_id, `${p.category} ${p.pattern_no} ${p.fabric}`)),
      ...notes.map((n) => hit('Note', '/notes', n.id, n.title, `/notes/${n.id}`, n.project_id, `${n.category} ${n.body}`)),
      ...tasks.map((t) => hit('Task', '/planner', t.id, t.title, '/planner?tab=tasks', t.project_id, t.notes)),
      ...events.map((e) => hit('Date', '/planner', e.id, e.title, `/planner?tab=calendar&day=${e.due_on}`, e.project_id, e.detail ?? '')),
      ...materials.map((m) => hit('Material', '/materials', m.id, m.name, '/materials', m.project_id, `${m.supplier} ${m.kind}`)),
      ...fits.map((f) => hit('Fit profile', '/fit-book', f.id, f.name, `/fit-book/${f.id}`, null)),
    ]
  }, [names, projects, looks, sketches, boards, patterns, notes, tasks, events, materials, fits])
}
function Results({ close }: { close: () => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0)
  const go = useNavigate(), hits = useHits(), list = useRef<HTMLUListElement>(null)
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return hits.slice(0, ALL_NAV.length)
    const score = (h: Hit) => (h.title.toLowerCase().startsWith(words[0]) ? 2 : h.title.toLowerCase().includes(words[0]) ? 1 : 0)
    return hits.filter((h) => words.every((w) => h.hay.includes(w))).sort((a, b) => score(b) - score(a)).slice(0, 40)
  }, [q, hits])
  const cur = Math.min(at, found.length - 1)
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [cur])
  const pick = (h?: Hit) => { if (h) { close(); go(h.to) } }
  return (<>
    <div className="flex items-center gap-3 border-b border-line px-4"><Search className="size-5 shrink-0 text-ink-2" aria-hidden />
      <input autoFocus role="combobox" aria-expanded aria-controls="search-hits" aria-activedescendant={found[cur] ? `hit-${cur}` : undefined} aria-label="Search the studio" placeholder="Search the studio" value={q} onChange={(e) => { setQ(e.target.value); setAt(0) }} className="min-h-14 w-full bg-transparent text-lg outline-none"
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((cur + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % Math.max(found.length, 1)) } else if (e.key === 'Enter') { e.preventDefault(); pick(found[cur]) } }} /></div>
    <ul ref={list} id="search-hits" role="listbox" aria-label="Results" className="relative isolate max-h-[min(60vh,26rem)] overflow-y-auto p-2">
      <Pill on="[aria-selected=true]" className="-z-1 rounded-lg bg-sunk duration-150!" />
      {found.map((h, i) => <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === cur} onPointerMove={() => setAt(i)} onClick={() => pick(h)} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-3 py-1.5')}><h.icon className="size-4.5 shrink-0 text-accent" aria-hidden /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{h.title}</span><span className="block truncate text-sm text-ink-2">{h.sub}</span></span>{i === cur && <CornerDownLeft className="size-4 text-ink-2" aria-hidden />}</li>)}
      {!found.length && <li className="px-3 py-8 text-center text-ink-2">Nothing matches “{q}”.</li>}
    </ul>
  </>)
}
export const SearchPalette = ({ open, close }: { open: boolean; close: () => void }) => (open ? <Palette close={close} /> : null)
function Palette({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Closing it here, while it is still on the page, lets it fade and gives the focus back to whatever had it.
  useLayoutEffect(() => { const d = ref.current, since = performance.now(); if (d && !d.open) d.showModal(); return () => { if (!d?.open) return; if (performance.now() - since > 60) fadeAway(d, 'dialog'); d.close() } }, [])
  return <dialog ref={ref} aria-label="Search" onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === e.currentTarget) close() }} className="mx-auto mt-[10vh] w-[calc(100vw-1.5rem)] max-w-xl rounded-2xl border border-line/70 bg-surface p-0 shadow-float"><div><Results close={close} /></div></dialog>
}

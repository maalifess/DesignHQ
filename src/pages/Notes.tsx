import { NotebookPen, Pin, Plus, SearchX } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { create } from 'zustand'
import { NOTE_CATEGORIES } from '@/lib/constants'
import { createRow, useProjectMap, useRows } from '@/lib/db'
import { ago } from '@/lib/format'
import { Pill, useGlide, useStagger } from '@/lib/motion'
import { useNewParam, useTitle } from '@/lib/nav'
import type { Note } from '@/lib/types'
import { Button, cx, EmptyState, ErrorState, Filters, LinkButton, Menu, SearchInput, Select, Skeleton } from '@/ui'
import { CollectionFilter, inCollection, type CollectionChoice } from './notes/CollectionFilter'
import { BLANK, noteTitle, plainText, TEMPLATES, UNTITLED, type Template } from './notes/content'
import { NoteEditor } from './notes/NoteEditor'

// The list's filters and scroll live outside the page, so they are as she left them when she comes back to it.
const useList = create<{ search: string; category: string; collection: CollectionChoice; scroll: number }>(() => ({ search: '', category: '', collection: 'all', scroll: 0 }))
const CLEAR = { search: '', category: '', collection: 'all' } as const

function NoteLink({ note, current, collection }: { note: Note; current: boolean; collection?: string }) {
  return (
    <Link to={`/notes/${note.id}`} state={{ fromList: true }} aria-current={current ? 'page' : undefined} className={cx('block rounded-xl px-3 py-3 transition-colors duration-200', !current && 'hover:bg-sunk/70')}>
      <span className="flex items-start gap-2"><span className="min-w-0 flex-1 truncate font-semibold">{noteTitle(note)}</span>{note.pinned && <><Pin className="pop-in mt-1 size-3.5 shrink-0 fill-current text-accent" aria-hidden /><span className="sr-only">Pinned</span></>}<span className="shrink-0 text-sm text-ink-2">{ago(note.updated_at)}</span></span>
      <span className="mt-0.5 line-clamp-2 text-sm break-words text-ink-2">{note.body.slice(0, 200) || 'Nothing written yet'}</span>
      <span className="mt-1.5 flex justify-between gap-3 text-xs font-medium"><span className="truncate">{note.category ?? 'General'}</span>{collection && <span className="truncate text-accent">{collection}</span>}</span>
    </Link>
  )
}

export default function Notes() {
  const { id } = useParams()
  const navigate = useNavigate()
  const fromList = Boolean((useLocation().state as { fromList?: boolean } | null)?.fromList)
  const { rows, loading, error, retry } = useRows('notes')
  const projects = useProjectMap()
  const { search, category, collection } = useList()
  const [wanted, setWanted] = useState<{ project: string | null } | null>(null), [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement>(null), glide = useGlide<HTMLDivElement>(), first = useStagger(!loading)
  const note = id ? rows.find((n) => n.id === id) : undefined
  useTitle(note ? noteTitle(note) : 'Notes')

  const add = async (t: Template = BLANK, project = collection === 'all' || collection === 'none' ? null : collection) => {
    if (busy) return
    setBusy(true)
    const row = await createRow('notes', { title: UNTITLED, category: t.id === 'blank' && category ? category : t.category, project_id: project, doc: t.doc as Note['doc'], body: plainText(t.doc) })
    setBusy(false)
    if (row) navigate(`/notes/${row.id}`, { state: { fresh: true } })
  }
  useNewParam((project) => setWanted({ project }))
  // Waits for the list: adding while it is still loading would cancel that load.
  useEffect(() => { if (wanted && !loading) { setWanted(null); void add(BLANK, wanted.project) } }, [wanted, loading]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || loading) return
    el.scrollTop = useList.getState().scroll
    if (fromList) el.querySelector<HTMLElement>('[aria-current=page]')?.focus({ preventScroll: true })
  }, [loading, fromList])

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return rows
      .filter((n) => (!category || (n.category ?? 'General') === category) && inCollection(collection, n.project_id))
      .filter((n) => { const hay = `${n.title} ${n.body} ${n.look_ref ?? ''} ${projects.get(n.project_id ?? '')?.title ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)) })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
  }, [rows, search, category, collection, projects])
  const filtered = Boolean(search || category || collection !== 'all')
  const categories = [...new Set([...NOTE_CATEGORIES, ...rows.flatMap((n) => (n.category ? [n.category] : []))])]

  return (
    <div className="grid items-start gap-6 print:block lg:grid-cols-[19rem_minmax(0,1fr)]">
      <section aria-label="All notes" className={cx('no-print min-w-0 max-lg:[animation:enter_0.4s_var(--ease-out)_backwards] lg:sticky lg:top-22 lg:flex lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col', id && 'hidden')}>
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[1.75rem] leading-tight font-bold sm:text-4xl lg:text-3xl">Notes</h1>
          <div className="flex gap-2"><Button variant="primary" icon={Plus} busy={busy} onClick={() => void add()}>New note</Button>
            <Menu label="New note from a template" icon={NotebookPen} className="border border-line-strong/70 bg-surface touch:size-11" items={TEMPLATES.map((t) => ({ label: t.label, onSelect: () => void add(t) }))} /></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2"><Filters active={Boolean(category) || collection !== 'all'} search={<SearchInput className="sm:col-span-2" label="Search notes" value={search} onChange={(v) => useList.setState({ search: v })} />}>
          <Select aria-label="Filter by category" value={category} onChange={(e) => useList.setState({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</Select>
          <CollectionFilter value={collection} onChange={(v) => useList.setState({ collection: v })} />
        </Filters></div>
        <div ref={scroller} onScroll={(e) => useList.setState({ scroll: e.currentTarget.scrollTop })} className="-mx-1 mt-3 px-1 py-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {loading ? <div className="space-y-2">{[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-22" />)}</div>
            : error && !rows.length ? <ErrorState message={error} retry={retry} />
            : !rows.length ? <EmptyState icon={NotebookPen} title="No notes yet" action={<Button variant="primary" onClick={() => void add()}>Write the first note</Button>}>Keep fittings, class notes and research here.</EmptyState>
            : !shown.length ? <EmptyState icon={SearchX} title="No notes match" action={filtered && <Button onClick={() => useList.setState(CLEAR)}>Clear filters</Button>}>Try another word, or look in every collection.</EmptyState>
            : <div ref={glide} className="relative isolate"><Pill on="[aria-current=page]" className="-z-1 rounded-xl bg-blush" /><ul className={cx('space-y-1', first)}>{shown.map((n) => <li key={n.id} data-flip={n.id}><NoteLink note={n} current={n.id === id} collection={projects.get(n.project_id ?? '')?.title} /></li>)}</ul></div>}
        </div>
      </section>
      <div className={cx('min-w-0', !id && 'hidden lg:block')}>
        {note ? <NoteEditor key={note.id} note={note} />
          : id && loading ? <Skeleton className="h-[70dvh]" />
          : id && error ? <ErrorState message={error} retry={retry} />
          : id ? <div className="[animation:fade_0.3s_ease-out_0.25s_backwards]" /* a note being moved to the trash passes through here on its way out */><EmptyState icon={NotebookPen} title="This note isn’t here" action={<><LinkButton to="/notes">See all notes</LinkButton><LinkButton to="/settings">Look in the trash</LinkButton></>}>It may have been moved to the trash.</EmptyState></div>
          : <div className="marking-paper enter rounded-2xl border border-line px-8 py-12"><h2 className="font-display text-2xl font-bold">Pick a note, or start one from a template</h2>
              <ul className="stagger mt-6 grid gap-3 xl:grid-cols-2">{[BLANK, ...TEMPLATES].map((t) => <li key={t.id}><button type="button" disabled={busy} onClick={() => void add(t)} className="lift flex h-full min-h-18 w-full flex-col items-start rounded-xl border border-line bg-surface px-4 py-3 text-left shadow-soft hover:border-line-strong"><span className="font-semibold">{t.label}</span><span className="text-sm text-ink-2">{t.hint}</span></button></li>)}</ul></div>}
      </div>
    </div>
  )
}

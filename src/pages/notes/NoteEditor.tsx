import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { ArrowLeft, Copy, FileText, Pin, PinOff, Printer, Trash2 } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { NOTE_CATEGORIES } from '@/lib/constants'
import { createRow, trashRow, updateRow, useProjectMap, useRows } from '@/lib/db'
import { ago } from '@/lib/format'
import { fadeAway } from '@/lib/motion'
import { toast } from '@/lib/toast'
import type { Note } from '@/lib/types'
import { Button, cx, Field, IconButton, Input, Menu, ProjectSelect, Select } from '@/ui'
import { contentFor, EXTENSIONS, nodeFor, noteTitle, TEMPLATES, UNTITLED, type Template } from './content'
import { Toolbar } from './Toolbar'
import { readDraft, useAutosave, type SaveState } from './useAutosave'

const STATE: Record<SaveState, string> = { saved: 'Saved', waiting: 'Saving', saving: 'Saving', failed: 'Not saved yet' }

/** Mount with key={note.id}: everything here belongs to that one note until it unmounts. */
export function NoteEditor({ note }: { note: Note }) {
  const navigate = useNavigate()
  const fresh = Boolean((useLocation().state as { fresh?: boolean } | null)?.fresh)
  const projects = useProjectMap()
  const { rows: looks } = useRows('looks')
  const listId = useId()
  const [draft] = useState(() => readDraft(note))
  const [start] = useState(() => { const n = { ...note, ...draft }; return { ...contentFor(n), title: n.title === UNTITLED ? '' : n.title, look: n.look_ref ?? '' } })
  const [title, setTitle] = useState(start.title), [look, setLook] = useState(start.look)
  const { state, change, flush, busy } = useAutosave(note.id, draft)
  const titleRef = useRef<HTMLTextAreaElement>(null), lookRef = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    extensions: EXTENSIONS, content: start.doc, shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'rich-text min-h-[45dvh] outline-none', 'aria-label': 'Note', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: e }) => change({ doc: e.getJSON(), body: e.getText({ blockSeparator: '\n' }).trim() }),
    onBlur: () => void flush(),
  })
  const info = useEditorState({ editor, selector: ({ editor: e }) => ({ empty: e.isEmpty, words: e.storage.characterCount.words() as number }) })

  useLayoutEffect(() => { const t = titleRef.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px` } }, [title])
  useEffect(() => { if (fresh) titleRef.current?.focus() }, [fresh])
  // Changes made on another device: take them only when nothing here is unsaved or being typed in.
  useEffect(() => {
    if (busy()) return
    if (document.activeElement !== titleRef.current) setTitle(note.title === UNTITLED ? '' : note.title)
    if (document.activeElement !== lookRef.current) setLook(note.look_ref ?? '')
    if (editor.isDestroyed || editor.isFocused) return
    const { doc } = contentFor(note)
    if (!nodeFor(doc).eq(editor.state.doc)) editor.commands.setContent(doc, { emitUpdate: false })
  }, [note, editor, busy])

  const setTitleText = (t: string) => { const clean = t.replace(/[\r\n]+/g, ' '); setTitle(clean); change({ title: clean.trim() || UNTITLED }) }
  const applyTemplate = (t: Template) => { editor.chain().setContent(t.doc, { emitUpdate: true }).focus('start').run(); void updateRow('notes', note.id, { category: t.category }) }
  const duplicate = async () => {
    await flush()
    const { doc } = contentFor({ doc: editor.getJSON(), body: '' })
    const row = await createRow('notes', { title: `${title.trim() || UNTITLED} copy`, category: note.category, project_id: note.project_id, look_ref: look.trim() || null, doc: doc as Note['doc'], body: editor.getText({ blockSeparator: '\n' }).trim() })
    if (row) { toast.ok('Note duplicated'); navigate(`/notes/${row.id}`) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText([title.trim() || UNTITLED, editor.getText({ blockSeparator: '\n' }).trim()].join('\n\n').trim()); toast.ok('Note copied as text') }
    catch { toast.error('Copying was blocked. Select the text and copy it instead.') }
  }
  const trash = async () => { await flush(); fadeAway(document.querySelector(`[data-flip="${note.id}"]`), 'item'); navigate('/notes'); await trashRow('notes', note.id, noteTitle({ title })) }

  const collection = projects.get(note.project_id ?? '')
  const lookNames = [...new Set(looks.filter((l) => !note.project_id || l.project_id === note.project_id).map((l) => l.name))]
  const categories = note.category && !NOTE_CATEGORIES.includes(note.category) ? [note.category, ...NOTE_CATEGORIES] : NOTE_CATEGORIES
  return (
    <article className="min-w-0 rounded-2xl border border-line bg-surface shadow-soft print:border-0 print:shadow-none">
      <div className="no-print flex items-center gap-1 border-b border-line py-1.5 pr-2 pl-3">
        <Link to="/notes" className="mr-1 inline-flex min-h-10 items-center gap-1.5 rounded-md pr-2 font-semibold lg:hidden"><ArrowLeft className="size-4.5" aria-hidden />Notes</Link>
        <p key={STATE[state]} className={cx('fade-in min-w-0 truncate text-sm', state === 'failed' ? 'font-semibold text-bad' : 'text-ink-2')}>{STATE[state]}{state === 'saved' && <span className="hidden sm:inline"> {ago(note.updated_at)}</span>}</p>
        {state === 'failed' && <Button size="sm" onClick={() => void flush()}>Try again</Button>}
        <span className="ml-auto" />
        <IconButton icon={note.pinned ? PinOff : Pin} label={note.pinned ? 'Unpin note' : 'Pin note'} onClick={() => void updateRow('notes', note.id, { pinned: !note.pinned })} />
        <Menu label="Note actions" items={[
          { label: 'Duplicate', icon: Copy, onSelect: () => void duplicate() }, { label: 'Copy as text', icon: FileText, onSelect: () => void copy() },
          { label: 'Print', icon: Printer, onSelect: () => window.print() }, { label: 'Move to trash', icon: Trash2, danger: true, onSelect: () => void trash() },
        ]} />
      </div>
      <div className="enter px-4 pt-5 sm:px-7">
        <textarea ref={titleRef} rows={1} value={title} maxLength={200} onChange={(e) => setTitleText(e.target.value)} onBlur={() => void flush()} aria-label="Note title" placeholder="Title"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); editor.commands.setTextSelection(0); editor.view.focus() /* TipTap's focus command waits a frame, so a fast first letter would land in the title */ } }}
          className="no-print block w-full resize-none overflow-hidden rounded-sm bg-transparent font-display text-3xl leading-tight font-bold placeholder:text-ink-2/60 focus-visible:outline-offset-4" />
        <h1 className="hidden font-display text-3xl font-bold print:block">{title || UNTITLED}</h1>
        <p className="hidden print:block">{[note.category, collection?.title, look].filter(Boolean).join(', ')}</p>
        <div className="no-print mt-4 grid grid-cols-2 gap-3 pb-4 sm:grid-cols-3">
          <Field label="Category"><Select value={note.category ?? 'General'} onChange={(e) => void updateRow('notes', note.id, { category: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Collection"><ProjectSelect value={note.project_id} onChange={(project_id) => void updateRow('notes', note.id, { project_id })} /></Field>
          <Field label="Look" className="col-span-2 sm:col-span-1"><Input ref={lookRef} list={listId} value={look} maxLength={200} placeholder="Which look is this about?" onChange={(e) => { setLook(e.target.value); change({ look_ref: e.target.value.trim() || null }) }} onBlur={() => void flush()} /></Field>
          <datalist id={listId}>{lookNames.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      </div>
      <Toolbar editor={editor} />
      <div className="enter relative px-4 py-4 [animation-delay:50ms] sm:px-7">
        {start.simplified && <p className="no-print mb-3 rounded-md bg-tape-soft px-3 py-2 text-sm text-tape-ink">This older note had formatting that can’t be shown here, so you’re seeing its text.</p>}
        <EditorContent editor={editor} className="[&_.tableWrapper]:overflow-x-auto [&_input[type=checkbox]]:mt-1 [&_li[data-checked=true]>div]:text-ink-2 [&_li[data-checked=true]>div]:line-through [&_td]:min-w-24 [&_th]:min-w-24 [&_th]:bg-sunk" />
        {info.empty && <div className="fade-in no-print pointer-events-none absolute inset-x-4 top-6 sm:inset-x-7">
          <p className="text-ink-2/80">Start writing, or begin with</p>
          <div className="stagger mt-3 flex flex-wrap gap-2">{TEMPLATES.map((t) => <Button key={t.id} size="sm" className="pointer-events-auto min-h-10" onClick={() => applyTemplate(t)}>{t.label}</Button>)}</div>
        </div>}
      </div>
      <p className="no-print border-t border-line px-4 py-2.5 text-sm text-ink-2 sm:px-7">{info.words === 1 ? '1 word' : `${info.words.toLocaleString('en')} words`}</p>
    </article>
  )
}

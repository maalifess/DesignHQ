import { CharacterCount } from '@tiptap/extension-character-count'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableRow } from '@tiptap/extension-table-row'
import { TaskItem } from '@tiptap/extension-task-item'
import { TaskList } from '@tiptap/extension-task-list'
import { getSchema, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { Note } from '@/lib/types'
import { safeUrl } from '../materials/calc'

export const UNTITLED = 'Untitled note'
export const noteTitle = (n: Pick<Note, 'title'>) => n.title.trim() || UNTITLED

export const EXTENSIONS = [
  // Version 3 of the starter kit already contains link and underline.
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, defaultProtocol: 'https', HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' }, isAllowedUri: (url, ctx) => /^(https?:|mailto:)/i.test(url) && Boolean(ctx.defaultValidate(url)) },
  }),
  TaskList, TaskItem.configure({ nested: true }),
  Table.configure({ resizable: false, renderWrapper: true }), TableRow, TableHeader, TableCell,
  CharacterCount,
]
const schema = getSchema(EXTENSIONS)

/** Tidies what she typed into a link: web addresses, email addresses, nothing else. */
export function linkHref(text: string): string | null {
  const t = text.trim()
  if (/^(mailto:)?[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/i.test(t)) return /^mailto:/i.test(t) ? t : `mailto:${t}`
  return safeUrl(t)
}

const text = (t: string): JSONContent[] | undefined => (t ? [{ type: 'text', text: t }] : undefined)
const p = (t = ''): JSONContent => ({ type: 'paragraph', content: text(t) })
const h = (t: string): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: text(t) })
const list = (type: 'bulletList' | 'orderedList', items: string[]): JSONContent => ({ type, content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) })
const tasks = (items: string[]): JSONContent => ({ type: 'taskList', content: items.map((t) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(t)] })) })
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content })

export interface Template { id: string; label: string; hint: string; category: string; doc: JSONContent }
export const BLANK: Template = { id: 'blank', label: 'Blank', hint: 'An empty page', category: 'General', doc: doc(p()) }
export const TEMPLATES: Template[] = [
  { id: 'fitting', label: 'Fitting notes', hint: 'What fits, what to change, next steps', category: 'Fitting Notes', doc: doc(h('What fits'), list('bulletList', ['']), h('What to change'), list('bulletList', ['']), h('Next steps'), tasks(['']), p()) },
  { id: 'research', label: 'Research', hint: 'A question, sources and what to use', category: 'Research', doc: doc(h('What I want to find out'), p(), h('Sources'), list('bulletList', ['']), h('What I noticed'), p(), h('How I could use it'), p()) },
  { id: 'class', label: 'Class notes', hint: 'Key points, techniques, homework', category: 'Class', doc: doc(h('Key points'), list('bulletList', ['']), h('Techniques shown'), p(), h('Questions to ask'), list('bulletList', ['']), h('To do before next class'), tasks(['']), p()) },
  { id: 'construction', label: 'Garment construction order', hint: 'A checklist from cutting to pressing', category: 'Construction', doc: doc(h('Before sewing'), tasks(['Press and square the fabric', 'Cut all pieces and mark notches', 'Fuse interfacing']), h('Construction order'), tasks(['Staystitch curved edges', 'Sew darts, pleats and gathers', 'Join shoulder and side seams', 'Set the sleeves', 'Attach collar, facings or waistband', 'Insert the zip or make buttonholes']), h('Finishing'), tasks(['Neaten seams', 'Sew the hem', 'Sew on buttons and hooks', 'Final press']), p()) },
]
export const plainText = (json: JSONContent): string => { const n = schema.nodeFromJSON(json); return n.textBetween(0, n.content.size, '\n', '\n').trim() }

/** What to open in the editor. Old notes have only text; documents the editor can't read fall back to their text. */
export function contentFor(note: Pick<Note, 'doc' | 'body'>): { doc: JSONContent; simplified: boolean } {
  if (note.doc) try {
    schema.nodeFromJSON(note.doc).check()
    const d = note.doc as JSONContent
    // Ending on a paragraph here means opening a note never counts as a change.
    return { doc: d.content?.at(-1)?.type === 'paragraph' ? d : { ...d, content: [...(d.content ?? []), p()] }, simplified: false }
  } catch { /* fall through to the text */ }
  return { doc: doc(...(note.body ?? '').split(/\r?\n/).map((t) => p(t))), simplified: Boolean(note.doc) }
}
export const nodeFor = (json: JSONContent) => schema.nodeFromJSON(json)

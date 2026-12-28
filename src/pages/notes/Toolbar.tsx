import { useEditorState, type Editor } from '@tiptap/react'
import { Bold, ExternalLink, Heading1, Heading2, Heading3, Italic, Link2, List, ListChecks, ListOrdered, Minus, Quote, Redo2, Strikethrough, Table2, Underline, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button, cx, Dialog, Field, IconButton, Input, type Icon } from '@/ui'
import { linkHref } from './content'

interface Tool { label: string; icon: Icon; run: () => void; active?: boolean; disabled?: boolean }
const Divider = () => <span aria-hidden className="mx-0.5 h-6 w-px shrink-0 self-center bg-line" />
const keep = (e: { preventDefault(): void }) => e.preventDefault() // keeps the text selection while pressing a button
// The highlight of a pressed tool spreads out from its middle.
const PRESS = 'relative isolate before:absolute before:inset-0.5 before:-z-1 before:rounded-md before:transition-[scale,opacity] before:duration-300 before:ease-spring'
const Tools = ({ tools }: { tools: Tool[] }) => tools.map((t) => <IconButton key={t.label} icon={t.icon} label={t.label} active={t.active} disabled={t.disabled} className={cx(PRESS, t.active ? 'bg-transparent! before:bg-wine' : 'before:scale-50 before:bg-wine before:opacity-0')} onMouseDown={keep} onClick={t.run} />)

export function Toolbar({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState(false)
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'), quote: e.isActive('blockquote'),
      link: e.isActive('link'), table: e.isActive('table'), undo: e.can().undo(), redo: e.can().redo(),
    }),
  })
  const c = () => { editor.view.focus(); return editor.chain().focus() } // view.focus() is immediate; the command waits a frame
  return (
    <div className="no-print sticky top-(--stick) z-20 border-b border-line bg-surface">
      <div role="toolbar" aria-label="Formatting" className="edges flex gap-0.5 overflow-x-auto px-2 py-1.5">
        <Tools tools={[{ label: 'Undo', icon: Undo2, disabled: !on.undo, run: () => c().undo().run() }, { label: 'Redo', icon: Redo2, disabled: !on.redo, run: () => c().redo().run() }]} />
        <Divider />
        <Tools tools={[
          { label: 'Bold', icon: Bold, active: on.bold, run: () => c().toggleBold().run() }, { label: 'Italic', icon: Italic, active: on.italic, run: () => c().toggleItalic().run() },
          { label: 'Underline', icon: Underline, active: on.underline, run: () => c().toggleUnderline().run() }, { label: 'Strikethrough', icon: Strikethrough, active: on.strike, run: () => c().toggleStrike().run() },
        ]} />
        <Divider />
        <Tools tools={[
          { label: 'Large heading', icon: Heading1, active: on.h1, run: () => c().toggleHeading({ level: 1 }).run() }, { label: 'Medium heading', icon: Heading2, active: on.h2, run: () => c().toggleHeading({ level: 2 }).run() },
          { label: 'Small heading', icon: Heading3, active: on.h3, run: () => c().toggleHeading({ level: 3 }).run() },
        ]} />
        <Divider />
        <Tools tools={[
          { label: 'Checklist', icon: ListChecks, active: on.task, run: () => c().toggleTaskList().run() }, { label: 'Bulleted list', icon: List, active: on.bullet, run: () => c().toggleBulletList().run() },
          { label: 'Numbered list', icon: ListOrdered, active: on.ordered, run: () => c().toggleOrderedList().run() }, { label: 'Quote', icon: Quote, active: on.quote, run: () => c().toggleBlockquote().run() },
        ]} />
        <Divider />
        <Tools tools={[
          { label: 'Link', icon: Link2, active: on.link, run: () => setLinking(true) }, { label: 'Dividing line', icon: Minus, run: () => c().setHorizontalRule().run() },
          { label: 'Insert table', icon: Table2, disabled: on.table, run: () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
        ]} />
      </div>
      <div className={cx('grid transition-[grid-template-rows,visibility] duration-300 ease-out', on.table ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]')}><div className="min-h-0 overflow-hidden"><div role="toolbar" aria-label="Table" className="flex gap-1 overflow-x-auto border-t border-line px-2 py-1">
        {([['Add row', () => c().addRowAfter().run()], ['Add column', () => c().addColumnAfter().run()], ['Delete row', () => c().deleteRow().run()], ['Delete column', () => c().deleteColumn().run()], ['Delete table', () => c().deleteTable().run()]] as const).map(([label, run]) => <Button key={label} size="sm" variant="ghost" onMouseDown={keep} onClick={run}>{label}</Button>)}
      </div></div></div>
      {linking && <LinkDialog editor={editor} onClose={() => setLinking(false)} />}
    </div>
  )
}

function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const current = (editor.getAttributes('link').href as string | undefined) ?? ''
  const [url, setUrl] = useState(current), [error, setError] = useState<string | null>(null)
  const safe = linkHref(current)
  const save = () => {
    const href = linkHref(url)
    if (!href) { setError('Enter a web address such as shop.com, or an email address.'); return }
    onClose()
    const chain = editor.chain().focus()
    if (editor.state.selection.empty && !current) chain.insertContent([{ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run()
    else chain.extendMarkRange('link').setLink({ href }).run()
  }
  return (
    <Dialog open onClose={onClose} title={current ? 'Change link' : 'Add a link'} size="sm" onSubmit={save} footer={<>{current && <Button variant="danger" onClick={() => { onClose(); editor.chain().focus().extendMarkRange('link').unsetLink().run() }}>Remove link</Button>}<Button type="submit" variant="primary">Save link</Button></>}>
      <Field label="Web or email address" error={error}><Input autoFocus value={url} onChange={(e) => { setUrl(e.target.value); setError(null) }} inputMode="url" autoCapitalize="none" placeholder="shop.com" /></Field>
      {safe && <a href={safe} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-10 items-center gap-1.5 font-semibold text-chalk underline"><ExternalLink className="size-4" aria-hidden />Open this link</a>}
    </Dialog>
  )
}

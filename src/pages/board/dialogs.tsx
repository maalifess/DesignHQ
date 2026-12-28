import { Check, Palette, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useProjectMap, useRows } from '@/lib/db'
import { plural } from '@/lib/format'
import { colourName, extractPalette, isHex } from '@/lib/images'
import { useStagger } from '@/lib/motion'
import type { Inspiration, Swatch } from '@/lib/types'
import { Button, cx, Dialog, EmptyState, ErrorState, Field, Input, LinkButton, ProjectSelect, SearchInput, Skeleton, Spinner, StudioImage } from '@/ui'
import { mergePalette } from './model'
import { openPicture } from './pictures'

export const matches = (r: Inspiration, q: string) => { const t = q.trim().toLowerCase(); return !t || [r.title, r.source_url ?? '', ...r.tags, ...r.palette.map((c) => c.name)].some((s) => s.toLowerCase().includes(t)) }

/** The main colours of one picture: put them on the board, or keep them in the palette. */
export function PictureColours({ path, onClose, onChips, onPalette }: { path: string; onClose: () => void; onChips: (c: Swatch[]) => void; onPalette: (c: Swatch[]) => void }) {
  const [found, setFound] = useState<Swatch[] | null>(null), [off, setOff] = useState<Set<string>>(new Set())
  useEffect(() => { let live = true; void openPicture(path, true).then((img) => { if (live) setFound(img ? extractPalette(img, 8) : []) }); return () => { live = false } }, [path])
  const picked = (found ?? []).filter((c) => !off.has(c.hex))
  return (
    <Dialog open onClose={onClose} title="Colours in this picture" footer={<><Button icon={Palette} disabled={!picked.length} onClick={() => onPalette(picked)}>Save to palette</Button><Button variant="primary" icon={Plus} disabled={!picked.length} onClick={() => onChips(picked)}>Add as chips</Button></>}>
      <div className="grid gap-5 sm:grid-cols-[11rem_1fr]">
        <StudioImage path={path} alt="The picture you selected" className="h-44 w-full rounded-xl" />
        {!found ? <Spinner label="Reading colours" /> : !found.length ? <p className="text-ink-2">No colours could be read from this picture.</p> : <ul className="grid grid-cols-2 content-start gap-2">{found.map((c, n) => { const on = !off.has(c.hex); return (
          <li key={c.hex} style={{ transitionDelay: `${n * 45}ms` }} className="transition-[translate,scale,opacity] duration-450 ease-spring starting:-translate-y-6 starting:scale-60 starting:opacity-0 sm:starting:-translate-x-16 sm:starting:translate-y-0"><button type="button" aria-pressed={on} onClick={() => setOff((s) => { const n = new Set(s); if (!n.delete(c.hex)) n.add(c.hex); return n })} className={cx('flex min-h-11 w-full items-center gap-2.5 rounded-md border px-2 text-left text-sm transition-[border-color,background-color,opacity,scale] duration-200 active:scale-97', on ? 'border-line-strong bg-raised' : 'border-line opacity-60')}><span className={cx('flex size-7 shrink-0 items-center justify-center rounded-xs border border-ink/15 transition-[scale] duration-300 ease-spring', !on && 'scale-80')} style={{ background: c.hex }}>{on && <Check className="pop-in size-4 rounded-full bg-white p-0.5 text-[#2a1019]" aria-hidden />}</span><span className="min-w-0 truncate">{c.name}</span></button></li>) })}</ul>}
      </div>
    </Dialog>
  )
}

/** Add a colour chip, or change one. */
export function ColourDialog({ start, quick, action, onClose, onUse, onPalette }: { start?: Swatch; quick: Swatch[]; action: string; onClose: () => void; onUse: (c: Swatch) => void; onPalette?: (c: Swatch) => void }) {
  const [hex, setHex] = useState(start?.hex ?? quick[0]?.hex ?? '#7a0c26'), [name, setName] = useState(start?.name ?? '')
  const full = /^#?[0-9a-f]{6}$/i.test(hex.trim()) ? `#${hex.trim().replace('#', '').toLowerCase()}` : null
  const swatch = full && { hex: full, name: name.trim() || colourName(full) }
  return (
    <Dialog open onClose={onClose} title={start ? 'Change colour' : 'Add a colour'} size="sm" onSubmit={() => swatch && onUse(swatch)} footer={<>{onPalette && <Button disabled={!swatch} onClick={() => swatch && onPalette(swatch)}>Save to palette</Button>}<Button type="submit" variant="primary" disabled={!swatch}>{action}</Button></>}>
      <div className="space-y-4">
        <div className="flex items-end gap-3"><input type="color" aria-label="Pick a colour" value={full ?? '#888888'} onChange={(e) => setHex(e.target.value)} className="h-16 w-20 shrink-0 cursor-pointer rounded-lg border border-line-strong bg-surface p-1" /><Field label="Colour code" className="flex-1" error={full ? null : 'Use six letters or numbers, like #7a0c26.'}><Input value={hex} onChange={(e) => setHex(e.target.value)} autoComplete="off" spellCheck={false} /></Field></div>
        <Field label="Name" optional><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={full ? colourName(full) : ''} maxLength={60} /></Field>
        {quick.length > 0 && <div><p className="mb-2 text-sm font-semibold">From your palettes</p><div className="flex flex-wrap gap-1.5">{quick.filter((c) => isHex(c.hex)).map((c) => <button key={c.hex} type="button" aria-label={`Use ${c.name || c.hex}`} title={c.name} onClick={() => { setHex(c.hex); setName(c.name) }} className="size-10 rounded-sm border border-ink/15 transition-[scale,box-shadow] duration-200 ease-out hover:scale-108 hover:shadow-lift active:scale-94" style={{ background: c.hex }} />)}</div></div>}
      </div>
    </Dialog>
  )
}
export function useQuickColours(palette: Swatch[], projectId: string | null) {
  const project = useProjectMap().get(projectId ?? '')
  return mergePalette(palette, project?.palette ?? []).slice(0, 24)
}

/** Choose saved pictures to place on the board. */
export function InspirationPicker({ onClose, onPick }: { onClose: () => void; onPick: (rows: Inspiration[]) => void }) {
  const { rows, loading, error, retry } = useRows('inspiration')
  const [q, setQ] = useState(''), [on, setOn] = useState<string[]>([]), stagger = useStagger(!loading)
  const shown = rows.filter((r) => matches(r, q)), picked = on.flatMap((id) => rows.find((r) => r.id === id) ?? [])
  return (
    <Dialog open onClose={onClose} title="Add from Inspiration" size="lg" footer={<Button variant="primary" disabled={!picked.length} onClick={() => onPick(picked)}>{picked.length ? `Add ${plural(picked.length, 'picture')}` : 'Add pictures'}</Button>}>
      {loading ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-square" />)}</div> : error ? <ErrorState message={error} retry={retry} />
        : !rows.length ? <EmptyState icon={Palette} title="No inspiration saved yet" action={<LinkButton to="/boards?view=inspiration">Open Inspiration</LinkButton>}>Save pictures you like there, then place them on any board.</EmptyState> : <>
          <SearchInput value={q} onChange={setQ} label="Search inspiration" className="mb-3" />
          {!shown.length && <p className="py-8 text-center text-ink-2">Nothing matches “{q}”.</p>}
          <ul className={cx('grid grid-cols-3 gap-2 sm:grid-cols-5', stagger)}>{shown.map((r) => { const n = on.indexOf(r.id); return (
            <li key={r.id}><button type="button" aria-pressed={n >= 0} aria-label={r.title || 'Untitled picture'} onClick={() => setOn((s) => (n >= 0 ? s.filter((x) => x !== r.id) : [...s, r.id]))} className={cx('group relative block aspect-square w-full overflow-hidden rounded-lg outline-3 outline-offset-2 transition-[outline-color,scale] duration-200 active:scale-95', n >= 0 ? 'scale-95 outline-wine' : 'outline-transparent focus-visible:outline-chalk')}><StudioImage path={r.image_path} alt="" className="size-full" />{n >= 0 && <span className="pop-in absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-wine text-xs font-bold text-on-wine">{n + 1}</span>}</button></li>) })}</ul></>}
    </Dialog>
  )
}

/** Title and collection of a board, for making one or changing one. */
export function BoardDetails({ heading, action, start, busy, onClose, onSave }: { heading: string; action: string; start: { title: string; project_id: string | null }; busy?: boolean; onClose: () => void; onSave: (v: { title: string; project_id: string | null }) => void }) {
  const [title, setTitle] = useState(start.title), [project, setProject] = useState(start.project_id), [error, setError] = useState<string | null>(null)
  return (
    <Dialog open onClose={onClose} title={heading} size="sm" onSubmit={() => { if (busy) return; if (!title.trim()) return setError('Give the board a name.'); onSave({ title: title.trim(), project_id: project }) }} footer={<><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" busy={busy}>{action}</Button></>}>
      <div className="space-y-4"><Field label="Title" error={error}><Input autoFocus value={title} onChange={(e) => { setTitle(e.target.value); setError(null) }} maxLength={120} placeholder="Winter florals" /></Field><Field label="Collection" optional><ProjectSelect value={project} onChange={setProject} /></Field></div>
    </Dialog>
  )
}

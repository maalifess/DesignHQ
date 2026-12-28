import { FileText, LoaderCircle, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useProfile } from '@/lib/auth'
import { PATTERN_STAGE } from '@/lib/constants'
import { inchFraction } from '@/lib/format'
import { useGarmentTypes } from '@/lib/garments'
import { removeFiles, uploadFile, useImageUrl } from '@/lib/images'
import { toast } from '@/lib/toast'
import type { Pattern, PatternStage } from '@/lib/types'
import { Button, cx, Field, ImagePicker, Input, ProjectSelect, Select, Textarea } from '@/ui'
import { NumberBox } from './parts'
import type { Autosave } from './useAutosave'

const STAGES = Object.entries(PATTERN_STAGE) as [PatternStage, string][]
const MAX_PDF = 20 * 1024 * 1024

export function DetailsTab({ auto, rows }: { auto: Autosave<'patterns'>; rows: Pattern[] }) {
  const garments = useGarmentTypes()
  const { view: p, edit, save } = auto
  const { units } = useProfile()
  const no = p.pattern_no?.trim().toLowerCase()
  const clash = no && rows.find((r) => r.id !== p.id && r.pattern_no?.trim().toLowerCase() === no)
  const at = STAGES.findIndex(([s]) => s === p.stage)
  const seam = Number(p.seam_allowance_mm) || 0
  const setImage = async (image_path: string | null) => { const old = p.image_path; if (await save({ image_path }) && old) void removeFiles([old]) }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="grid min-w-0 gap-6 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <div role="group" aria-label="Stage">
          <p aria-hidden className="mb-1.5 text-sm font-semibold">Stage</p>
          <ol className="grid grid-cols-4 gap-1.5">{STAGES.map(([s, label], i) => (
            <li key={s}><button type="button" aria-pressed={s === p.stage} onClick={() => edit({ stage: s })} className="group block min-h-11 w-full rounded-xs text-left"><span className="block h-2.5 overflow-hidden rounded-xs bg-sunk transition-colors duration-200 group-hover:bg-line"><span className={cx('tape-in block h-full bg-wine transition-[scale] duration-350 ease-out', i > at && 'scale-x-0')} style={{ transitionDelay: `${(i <= at ? i : STAGES.length - 1 - i) * 70}ms` }} /></span><span className={cx('mt-1.5 block truncate text-sm transition-colors duration-200', s === p.stage ? 'font-bold text-accent' : 'text-ink-2 group-hover:text-ink')}>{label}</span></button></li>
          ))}</ol>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pattern number" hint={clash ? `${clash.title} already uses this number` : undefined}><Input value={p.pattern_no ?? ''} maxLength={24} onChange={(e) => edit({ pattern_no: e.target.value || null })} /></Field>
          <Field label="Category"><Select value={p.category ?? ''} onChange={(e) => edit({ category: e.target.value || null })}><option value="">Choose one</option>{p.category && !garments.includes(p.category) && <option>{p.category}</option>}{garments.map((g) => <option key={g}>{g}</option>)}</Select></Field>
          <Field label="Collection"><ProjectSelect value={p.project_id} onChange={(project_id) => edit({ project_id })} /></Field>
          <Field label="Seam allowance (mm)" hint={units === 'in' ? `About ${inchFraction(seam / 10)}` : undefined}><NumberBox value={seam} onChange={(n) => edit({ seam_allowance_mm: n })} empty={0} min={0} max={200} /></Field>
          <Field label="Main fabric"><Input value={p.fabric ?? ''} maxLength={300} placeholder="Wool blend, 280 gsm" onChange={(e) => edit({ fabric: e.target.value || null })} /></Field>
          <Field label="Notions"><Input value={p.notions ?? ''} maxLength={300} placeholder="Zip, interfacing, 4 buttons" onChange={(e) => edit({ notions: e.target.value || null })} /></Field>
        </div>
        <Field label="Description"><Textarea rows={4} value={p.description ?? ''} placeholder="Silhouette, block it was drafted from, order of construction" onChange={(e) => edit({ description: e.target.value || null })} /></Field>
        <Field label="Measurement notes"><Textarea rows={4} value={p.measurements ?? ''} placeholder="Finished lengths, ease, changes after the toile" onChange={(e) => edit({ measurements: e.target.value || null })} /></Field>
      </div>
      <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-1">
        <ImagePicker value={p.image_path} onChange={(path) => void setImage(path)} folder="patterns" />
        <PdfSlot auto={auto} />
      </div>
    </div>
  )
}
function PdfSlot({ auto }: { auto: Autosave<'patterns'> }) {
  const { view: p, save } = auto
  const url = useImageUrl(p.file_path)
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const take = async (file: File | undefined) => {
    if (!file || busy) return
    setProblem(null)
    // Some phones report no type, so the first bytes decide.
    const head = await file.slice(0, 1024).text().catch(() => '')
    if (!head.includes('%PDF-') || (file.type && file.type !== 'application/pdf')) return setProblem('That is not a PDF. Choose a PDF file.')
    if (file.size > MAX_PDF) return setProblem('That PDF is over 20 MB. Export a smaller one and try again.')
    setBusy(true)
    const old = p.file_path
    const path = await uploadFile(file.type ? file : new File([file], file.name, { type: 'application/pdf' }), 'patterns')
    if (path && await save({ file_path: path, file_name: file.name.slice(0, 200) })) { if (old) void removeFiles([old]); toast.ok(old ? 'PDF replaced' : 'PDF attached') }
    setBusy(false)
  }
  const remove = async () => { const old = p.file_path; if (await save({ file_path: null, file_name: null }) && old) { void removeFiles([old]); toast.ok('PDF removed') } }
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold">Pattern PDF</span>
      <input ref={input} type="file" accept="application/pdf,.pdf" aria-label="Pattern PDF" tabIndex={-1} className="sr-only" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = '' }} />
      {p.file_path ? (
        <div className="enter rounded-lg border border-line bg-surface shadow-soft">
          {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-3 px-3.5 py-3 font-semibold transition-colors duration-200 hover:bg-sunk/60"><FileText className="size-5 shrink-0 text-accent" aria-hidden /><span className="min-w-0"><span className="block truncate">{p.file_name || 'Pattern PDF'}</span><span className="block text-sm font-normal text-ink-2">Open in a new tab</span></span></a>
            : <p className="flex min-h-12 items-center gap-3 px-3.5 py-3 text-ink-2"><FileText className="size-5 shrink-0" aria-hidden /><span className="min-w-0 truncate">{url === null ? 'This file could not be found' : p.file_name || 'Pattern PDF'}</span></p>}
          <div className="flex gap-1 border-t border-line p-1.5"><Button size="sm" variant="ghost" icon={Upload} busy={busy} onClick={() => input.current?.click()}>Replace</Button><Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={() => void remove()}>Remove</Button></div>
        </div>
      ) : <button type="button" disabled={busy} onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void take(e.dataTransfer.files[0]) }} className="flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-line-strong/70 px-4 py-5 text-ink-2 transition-colors hover:border-chalk hover:text-ink">{busy ? <><LoaderCircle className="size-5 animate-spin" aria-hidden />Uploading</> : <><FileText className="size-5" aria-hidden /><span className="font-semibold">Attach a PDF</span><span className="text-sm">up to 20 MB</span></>}</button>}
      {problem && <p role="alert" className="enter mt-1.5 text-sm text-bad">{problem}</p>}
    </div>
  )
}

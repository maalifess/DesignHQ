import { BookOpen, CalendarDays, CheckSquare, Images, NotebookPen, PencilRuler, RotateCcw, Ruler, Scissors, Shirt, ShoppingBag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { deleteForever, TABLE_NAMES } from '@/lib/backup'
import { restoreRow, TRASHABLE, useTrash, type TrashableTable, type TrashItem } from '@/lib/db'
import { ago, plural } from '@/lib/format'
import { toast } from '@/lib/toast'
import { PublicImage } from '@/pages/portfolio/PublicImage'
import { Button, confirm, EmptyState, ErrorState, SearchInput, Select, Skeleton, StudioImage, type Icon } from '@/ui'

const ICONS: Record<TrashableTable, Icon> = { projects: Shirt, looks: Shirt, sketches: PencilRuler, patterns: Scissors, notes: NotebookPen, deadlines: CalendarDays, tasks: CheckSquare, moodboards: Images, inspiration: Images, materials: ShoppingBag, fit_profiles: Ruler, portfolio_pieces: BookOpen }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const titleOf = ({ table, row }: TrashItem) => ('title' in row ? row.title : row.name) || `Untitled ${TABLE_NAMES[table][0]}`
const pictureOf = ({ row }: TrashItem): string | null => ('cover_path' in row ? row.cover_path : 'items' in row ? row.items.find((i) => i.type === 'image' && i.path)?.path : 'images' in row ? row.images[0]?.path : 'image_path' in row ? row.image_path : null) ?? null

export function TrashSection() {
  const { items, loading, error, retry } = useTrash()
  const [q, setQ] = useState(''), [type, setType] = useState<TrashableTable | ''>('')
  const [busy, setBusy] = useState<string | null>(null), [progress, setProgress] = useState<[number, number] | null>(null)
  const list = items.filter((i) => (!type || i.table === type) && titleOf(i).toLowerCase().includes(q.trim().toLowerCase()))
  const types = TRASHABLE.filter((t) => items.some((i) => i.table === t))

  const restore = async (item: TrashItem) => {
    setBusy(item.row.id)
    // A look can only be seen inside its collection, so bring that back as well.
    const parent = item.table === 'looks' ? items.find((i) => i.table === 'projects' && i.row.id === item.row.project_id) : undefined
    if ((!parent || (await restoreRow('projects', parent.row.id))) && (await restoreRow(item.table, item.row.id))) toast.ok(parent ? `Restored “${titleOf(item)}” and its collection “${titleOf(parent)}”` : `Restored “${titleOf(item)}”`)
    setBusy(null)
  }
  const forever = async (item: TrashItem) => {
    const extra = item.table === 'projects' ? ' All of its looks and their pictures are deleted with it. Its sketches, notes, patterns and tasks stay in the studio without a collection.' : ''
    if (!(await confirm({ title: `Delete “${titleOf(item)}” forever?`, body: `This ${TABLE_NAMES[item.table][0]} and its files can’t be brought back.${extra}`, action: 'Delete forever' }))) return
    setBusy(item.row.id)
    if (await deleteForever([item])) toast.ok('Deleted forever')
    setBusy(null)
  }
  const empty = async () => {
    const all = items, n = all.length, cols = all.filter((i) => i.table === 'projects').length
    if (!(await confirm({ title: `Delete ${plural(n, 'thing')} forever?`, body: `Everything in the trash goes, along with its pictures and files. This can’t be undone.${cols ? ` All looks in the ${plural(cols, 'deleted collection')} go too.` : ''}`, action: `Delete ${plural(n, 'thing')}` }))) return
    setProgress([0, n])
    const gone = await deleteForever(all, (a, b) => setProgress([a, b]))
    setProgress(null)
    if (gone === n) toast.ok('Trash emptied'); else if (gone) toast.info(`Deleted ${gone} of ${n}. The rest are still in the trash.`)
  }
  if (error) return <ErrorState message={error} retry={retry} />
  if (loading) return <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-18" />)}</div>
  if (!items.length) return <EmptyState icon={Trash2} title="The trash is empty">Things you delete wait here until you delete them for good, so nothing is lost by accident.</EmptyState>
  return (
    <section aria-label="Trash">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} label="Search the trash" className="min-w-48 flex-1" />
        <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value as TrashableTable | '')} className="w-46"><option value="">Everything ({items.length})</option>{types.map((t) => <option key={t} value={t}>{cap(TABLE_NAMES[t][1])} ({items.filter((i) => i.table === t).length})</option>)}</Select>
        <Button variant="danger" icon={Trash2} busy={Boolean(progress)} disabled={Boolean(busy)} onClick={() => void empty()}>{progress ? `Deleting ${progress[0]} of ${progress[1]}` : 'Empty trash'}</Button>
      </div>
      {!list.length ? <p className="rounded-xl border-2 border-dashed border-line px-5 py-10 text-center text-ink-2">Nothing in the trash matches. <button type="button" className="font-semibold text-accent underline underline-offset-3" onClick={() => { setQ(''); setType('') }}>Show everything</button></p>
        : <ul className="divide-y divide-line rounded-xl border border-line bg-surface">{list.map((item) => {
          const pic = pictureOf(item), I = ICONS[item.table], off = Boolean(progress) || busy === item.row.id
          return (
            <li key={`${item.table}${item.row.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
              {pic && item.table === 'portfolio_pieces' ? <PublicImage path={pic} alt="" sizes="3.5rem" className="size-14 min-h-0! shrink-0 rounded-md object-cover" /> : pic ? <StudioImage path={pic} alt="" className="size-14 shrink-0 rounded-md" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-md bg-sunk text-ink-2"><I className="size-6" aria-hidden /></span>}
              <div className="min-w-32 flex-1"><p className="font-semibold break-words">{titleOf(item)}</p><p className="text-sm text-ink-2">{cap(TABLE_NAMES[item.table][0])}, deleted {ago(item.row.deleted_at ?? '')}</p></div>
              <div className="ml-auto flex gap-1.5"><Button size="sm" icon={RotateCcw} disabled={off} onClick={() => void restore(item)} aria-label={`Restore ${titleOf(item)}`}>Restore</Button><Button size="sm" variant="ghost" className="text-bad!" disabled={off} onClick={() => void forever(item)} aria-label={`Delete ${titleOf(item)} forever`}>Delete forever</Button></div>
            </li>
          )
        })}</ul>}
    </section>
  )
}

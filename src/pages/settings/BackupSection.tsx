import { Download, FolderOpen } from 'lucide-react'
import { useRef, useState } from 'react'
import { makeBackup, planProfile, planRestore, readBackup, restoreBackup, TABLE_NAMES, type Backup, type Plan, type ProfilePlan, type RestoreReport } from '@/lib/backup'
import { useAuth } from '@/lib/auth'
import { formatDay, plural, toDay, today } from '@/lib/format'
import { explain } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import { Button, Panel, Switch } from '@/ui'

export const Meter = ({ done, total, label }: { done: number; total: number; label: string }) => (
  <div className="mt-4"><p className="mb-1.5 text-sm font-semibold tabular-nums" role="status">{label}{total > 0 && ` ${done} of ${total}`}</p><div className="h-3.5 overflow-hidden rounded-xs bg-sunk"><div className="h-full bg-tape transition-[width]" style={{ width: `${total ? (done / total) * 100 : 4}%` }} /></div></div>
)
const size = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`)

export function BackupSection() { return <div className="space-y-6"><Save /><Restore /></div> }
function Save() {
  const LAST = `atelier-last-backup-${useAuth().userId}`
  const [pictures, setPictures] = useState(true), [work, setWork] = useState<[number, number] | null>(null)
  const [note, setNote] = useState<string | null>(null), [last, setLast] = useState(() => localStorage.getItem(LAST))
  const run = async () => {
    setWork([0, 0]); setNote(null)
    try {
      const b = await makeBackup(pictures, (d, t) => setWork([d, t]))
      const url = URL.createObjectURL(b.blob), a = document.createElement('a')
      a.href = url; a.download = `atelier-${today()}.json`; document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      localStorage.setItem(LAST, today()); setLast(today())
      setNote(`Saved ${plural(b.rows, 'item')}${pictures ? ` and ${plural(b.pictures, 'file')}` : ' without pictures'} (${size(b.blob.size)}).${b.missing ? ` ${plural(b.missing, 'file')} could not be found and ${b.missing === 1 ? 'is' : 'are'} not in the backup.` : ''}`)
      toast.ok('Backup downloaded')
    } catch (e) { toast.error(explain(e)) }
    setWork(null)
  }
  return (
    <Panel title="Download a backup">
      <p className="text-ink-2">One file with everything you have made here, including what is in the trash. Keep a copy somewhere other than this device.</p>
      <div className="my-5 max-w-md"><Switch checked={pictures} onChange={setPictures} label="Include pictures and pattern files" hint="Makes a much bigger file, but a complete one." /></div>
      <Button variant="primary" icon={Download} busy={Boolean(work)} onClick={() => void run()}>Download backup</Button>
      {work && <Meter done={work[0]} total={work[1]} label={work[1] ? 'Packing pictures' : 'Gathering your work'} />}
      {note ? <p role="status" className="mt-3 text-sm">{note}</p> : last && <p className="mt-3 text-sm text-ink-2">Last downloaded on this device: {formatDay(last)}</p>}
    </Panel>
  )
}
/** Says what the switch will do, and above all what it replaces. */
function profileHint({ patch, live }: ProfilePlan): string {
  const swaps = [patch.units && ['measurement units', patch.units === 'in' ? 'inches' : 'centimetres'], patch.currency && ['currency', patch.currency], patch.week_starts_on !== undefined && ['first day of the week', { 0: 'Sunday', 1: 'Monday', 6: 'Saturday' }[patch.week_starts_on]]].filter((s): s is string[] => Boolean(s))
  const list = (words: string[]) => new Intl.ListFormat('en-GB').format(words), one = swaps.length === 1
  return ['Words are only filled in where you have none.', swaps.length > 0 && `Your ${list(swaps.map((s) => s[0]))} ${one ? 'is' : 'are'} replaced with the ${one ? 'one' : 'ones'} in the backup: ${list(swaps.map((s) => s[1]))}.`, live && `Your portfolio page is published, so what is filled in there shows straight away${patch.portfolio_email ? ', your email address included' : ''}.`].filter(Boolean).join(' ')
}
function Restore() {
  const [file, setFile] = useState<{ name: string; backup: Backup; plan: Plan[]; profile: ProfilePlan | null } | null>(null), [bring, setBring] = useState(false)
  const [checking, setChecking] = useState(false), [error, setError] = useState<string | null>(null)
  const [work, setWork] = useState<[number, number] | null>(null), [report, setReport] = useState<RestoreReport | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const choose = async (f?: File) => {
    if (!f) return
    setChecking(true); setError(null); setReport(null); setFile(null)
    try { const backup = await readBackup(f), plan = await planRestore(backup), profile = await planProfile(backup); setBring(Boolean(profile?.suggest)); setFile({ name: f.name, backup, plan, profile }) } catch (e) { setError(explain(e)) }
    setChecking(false)
  }
  const run = async () => {
    if (!file) return
    setWork([0, 0]); setError(null)
    try { setReport(await restoreBackup(file.backup, withProfile, (d, t) => setWork([d, t]))); setFile(null) }
    catch (e) { setError(`${explain(e)} What was added so far is safe. Choose the file again to add the rest.`); setFile(null) }
    setWork(null)
  }
  const add = file?.plan.reduce((n, p) => n + p.add, 0) ?? 0, have = file?.plan.reduce((n, p) => n + p.have, 0) ?? 0
  const withProfile = bring && Boolean(file?.profile)
  const added = report ? Object.values(report.added).reduce((a, b) => a + b, 0) : 0
  return (
    <Panel title="Restore from a backup">
      <p className="text-ink-2">Puts back anything that is missing. None of the work you have now is changed or replaced. A backup from another account works too. Portfolio pieces come back hidden from your public page.</p>
      <input ref={input} type="file" accept="application/json,.json" aria-label="Backup file" tabIndex={-1} className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
      {!file && <Button className="mt-4" icon={FolderOpen} busy={checking} onClick={() => input.current?.click()}>Choose a backup file</Button>}
      {error && <p role="alert" className="mt-4 rounded-md bg-bad-soft px-4 py-3 text-bad">{error}</p>}
      {file && <div className="mt-4 rounded-lg bg-sunk p-4">
        <p className="font-semibold break-all">{file.name}</p><p className="text-sm text-ink-2">Made {formatDay(toDay(new Date(file.backup.exported_at)), { year: true })}{file.backup.files.length ? `, with ${plural(file.backup.files.length, 'file')}` : ', without pictures'}</p>
        {file.backup.copy && <p className="mt-3 max-w-xl rounded-lg bg-tape-soft px-3 py-2 text-sm text-tape-ink">This was made in another account. Everything in it is added here as a copy, and the other account keeps its own.{!file.backup.files.length && ' It has no pictures in it, so those will be missing. To bring them too, download it again there with pictures included.'}</p>}
        <table className="mt-3 w-full max-w-md text-sm"><thead><tr className="border-b border-line-strong text-left"><th className="py-1.5 font-semibold">In the backup</th><th className="py-1.5 text-right font-semibold">To add</th><th className="py-1.5 text-right font-semibold">Already here</th></tr></thead>
          <tbody>{file.plan.map((p) => <tr key={p.table} className="border-b border-line"><td className="py-1.5 first-letter:uppercase">{TABLE_NAMES[p.table][1]}</td><td className="py-1.5 text-right tabular-nums">{p.add}</td><td className="py-1.5 text-right text-ink-2 tabular-nums">{p.have}</td></tr>)}</tbody></table>
        {file.backup.unreadable > 0 && <p className="mt-3 text-sm text-bad">{plural(file.backup.unreadable, 'item')} in the file can’t be read and will be left out.</p>}
        {!add && <p className="mt-3 text-sm">{have ? `Everything in this backup is already here.${file.backup.files.length ? ' You can still put back any missing pictures.' : ''}` : file.profile ? 'This backup has no work in it, only a profile.' : 'This backup has nothing in it.'}</p>}
        {file.profile && !work && <div className="mt-4 max-w-xl border-t border-line pt-4"><Switch checked={bring} onChange={setBring} label="Also bring back my profile and preferences" hint={profileHint(file.profile)} /></div>}
        {work ? <Meter done={work[0]} total={work[1]} label="Restoring" /> : <div className="mt-4 flex flex-wrap gap-2">{(add > 0 || withProfile || file.backup.files.length > 0) && <Button variant="primary" onClick={() => void run()}>{add ? `Add ${plural(add, 'item')}` : withProfile ? 'Bring back my profile' : 'Put back missing pictures'}</Button>}<Button onClick={() => setFile(null)}>Cancel</Button></div>}
      </div>}
      {report && <div role="status" className="mt-4 rounded-lg bg-good-soft px-4 py-3">
        <p className="font-semibold">{added ? `Added ${plural(added, 'item')}` : report.profile === 'back' ? 'Brought back your profile and preferences' : 'Nothing needed adding'}{report.pictures ? ` and put back ${plural(report.pictures, 'file')}` : ''}.</p>
        {added > 0 && <ul className="mt-1 list-disc pl-5 text-sm">{(Object.entries(report.added) as [keyof typeof TABLE_NAMES, number][]).map(([t, n]) => <li key={t}>{plural(n, ...TABLE_NAMES[t])}</li>)}</ul>}
        {added > 0 && report.profile === 'back' && <p className="mt-1 text-sm">Your profile and preferences are back too.</p>}
        {report.takenSlug && <p className="mt-1 text-sm">The portfolio address “{report.takenSlug}” is already in use, perhaps by your other account, so it was left out. You can choose another in Page details, under Portfolio.</p>}
        {report.profile === 'failed' && <p className="mt-1 text-sm font-semibold text-bad">Your profile could not be brought back. Choose the file again to try once more.</p>}
        {report.skipped > 0 && <p className="mt-1 text-sm">Skipped {plural(report.skipped, 'item')} already here.</p>}
        {report.failed + report.picturesFailed > 0 && <p className="mt-1 text-sm font-semibold text-bad">Could not add {[report.failed && plural(report.failed, 'item'), report.picturesFailed && plural(report.picturesFailed, 'file')].filter(Boolean).join(' and ')}.</p>}
      </div>}
    </Panel>
  )
}

import { useQuery } from '@tanstack/react-query'
import { Archive, KeyRound, Palette, SlidersHorizontal, Trash2, UserRound } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTrash } from '@/lib/db'
import { findOldWork } from '@/lib/importOld'
import { useTitle } from '@/lib/nav'
import { Pill } from '@/lib/motion'
import { cx, PageHeader, type Icon } from '@/ui'
import { Account } from './settings/Account'
import { Appearance } from './settings/Appearance'
import { BackupSection } from './settings/BackupSection'
import { OldWork } from './settings/OldWork'
import { Preferences } from './settings/Preferences'
import { ProfileForm } from './settings/ProfileForm'
import { TrashSection } from './settings/TrashSection'

const SECTIONS: { id: string; label: string; icon: Icon; show: () => React.ReactNode }[] = [
  { id: 'profile', label: 'Profile', icon: UserRound, show: () => <ProfileForm /> },
  { id: 'appearance', label: 'Appearance', icon: Palette, show: () => <Appearance /> },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal, show: () => <Preferences /> },
  { id: 'account', label: 'Account', icon: KeyRound, show: () => <Account /> },
  { id: 'trash', label: 'Trash', icon: Trash2, show: () => <TrashSection /> },
  { id: 'backup', label: 'Backup', icon: Archive, show: () => <BackupSection /> },
]
export default function Settings() {
  useTitle('Settings')
  const [params] = useSearchParams()
  const { items } = useTrash()
  const old = useQuery({ queryKey: ['old-work'], queryFn: findOldWork, staleTime: Infinity, retry: false })
  const now = SECTIONS.find((s) => s.id === params.get('section')) ?? SECTIONS[0]
  const tab = useRef<HTMLAnchorElement>(null)
  useEffect(() => { void tab.current?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [now]) // the row of tabs scrolls sideways on a phone
  return (<>
    <PageHeader title="Settings" />
    {Boolean(old.data?.length) && <OldWork items={old.data!} recheck={() => void old.refetch()} />}
    <div className="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Settings" className="-mx-4 overflow-x-auto px-4 edges lg:sticky lg:top-22 lg:mx-0 lg:px-0"><ul className="relative isolate flex gap-1 lg:flex-col"><Pill on="[aria-current=page]" className="btn-wine -z-1 rounded-lg bg-wine" />
        {SECTIONS.map((s) => <li key={s.id} className="shrink-0"><Link to={`?section=${s.id}`} replace ref={s === now ? tab : undefined} aria-current={s === now ? 'page' : undefined} className={cx('flex min-h-10 items-center gap-2.5 rounded-lg px-3 font-semibold transition-colors duration-200 touch:min-h-11', s === now ? 'text-on-wine' : 'hover:bg-sunk')}><s.icon className="size-4.5" aria-hidden />{s.label}{s.id === 'trash' && items.length > 0 && <span className="ml-auto tabular-nums opacity-80">{items.length}</span>}</Link></li>)}
      </ul></nav>
      <div key={now.id} className="enter max-w-3xl min-w-0">{now.show()}</div>
    </div>
  </>)
}

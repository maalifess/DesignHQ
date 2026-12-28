import { LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Search, Smartphone } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, useProfile } from '@/lib/auth'
import { startLiveSync } from '@/lib/db'
import { install, useInstall } from '@/lib/install'
import { upgradeLegacyImages } from '@/lib/legacy'
import { Pill } from '@/lib/motion'
import { studioName } from '@/lib/nav'
import { cx, Dialog, HangerIcon, Spinner } from '@/ui'
import { ErrorBoundary } from './ErrorBoundary'
import { ALL_NAV, NAV, SETTINGS, type NavItem } from './navItems'
import { QuickAdd } from './QuickAdd'
import { SearchPalette } from './SearchPalette'
import { TimerButton } from './Timer'

const Item = ({ n, slim }: { n: NavItem; slim?: boolean }) => (
  <NavLink to={n.to} end={n.end} title={slim ? n.label : undefined} className={({ isActive }) => cx('group/nav flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-white', slim && 'justify-center px-0', isActive ? 'text-[#7a0c26]' : 'text-white/88 hover:bg-white/10 hover:text-white')}>
    <n.icon className="size-4.5 shrink-0 transition-transform duration-300 ease-spring group-hover/nav:scale-112 group-hover/nav:-rotate-6" aria-hidden />{slim ? <span className="sr-only">{n.label}</span> : n.label}
  </NavLink>
)
export function Layout() {
  const { signOut } = useAuth()
  const { name, loading } = useProfile(), studio = studioName(name)
  const { pathname } = useLocation(), navigate = useNavigate()
  const { offer, installed } = useInstall()
  const [slim, setSlimState] = useState(() => localStorage.getItem('atelier-slim') === '1')
  const [search, setSearch] = useState(false), [more, setMore] = useState(false)
  const setSlim = (v: boolean) => { setSlimState(v); localStorage.setItem('atelier-slim', v ? '1' : '0') }
  useEffect(() => { const stop = startLiveSync(); void upgradeLegacyImages().catch(() => {}); return stop }, [])
  useEffect(() => { setMore(false); window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch((s) => !s) } }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  // Notes sit beside their list, so moving between them is not a new page.
  const page = pathname.startsWith('/notes') ? '/notes' : pathname
  const phone = ALL_NAV.filter((n) => ['/', '/collections', '/sketchbook', '/planner'].includes(n.to))
  const under = !phone.some((n) => pathname === n.to || (n.to !== '/' && pathname.startsWith(`${n.to}/`))) // somewhere that lives behind More
  return (
    <div className="flex min-h-dvh pl-(--side)">
      <a href="#main" className="sr-only z-50 rounded-md bg-surface px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className={cx('wall no-print sticky top-0 hidden h-dvh shrink-0 flex-col isolate overflow-x-hidden overflow-y-auto bg-(image:--velvet) text-white transition-[width,padding] duration-300 ease-out lg:flex', slim ? 'w-17 px-2.5' : 'w-58 pr-4.5 pl-3 stitched')}>
        <Pill on="[aria-current=page]" className="-z-1 rounded-lg bg-white shadow-[0_6px_16px_-8px_rgb(0_0_0/0.6)]" />
        <Link to="/" className={cx('sway-host mt-4 mb-4 flex items-center gap-3 rounded-md whitespace-nowrap focus-visible:outline-white', slim ? 'justify-center' : 'px-2')} aria-label={`${studio}, home`}><HangerIcon sway={16} className="w-9 shrink-0" />{!slim && <span className="min-w-0 font-display text-xl leading-none font-bold"><span title={studio} className="-mb-1 block min-h-6 truncate pb-1">{!loading && studio.replace(/ Atelier$/, '')}</span>Atelier</span>}</Link>
        <nav aria-label="Main" className="flex-1 space-y-4 pb-4">{NAV.map((g, i) => <div key={i} className="space-y-0.5">{g.heading && !slim && <p className="px-3 pb-1 text-sm text-white/70">{g.heading}</p>}{g.items.map((n) => <Item key={n.to} n={n} slim={slim} />)}</div>)}</nav>
        <div className="space-y-0.5 border-t border-white/20 py-3"><Item n={SETTINGS} slim={slim} />
          {[{ l: slim ? 'Widen menu' : 'Narrow menu', I: slim ? PanelLeftOpen : PanelLeftClose, f: () => setSlim(!slim) }, { l: 'Sign out', I: LogOut, f: () => void signOut() }].map(({ l, I, f }) => <button key={l} type="button" title={slim ? l : undefined} onClick={f} className={cx('flex min-h-10 w-full items-center gap-3 rounded-lg px-3 font-medium whitespace-nowrap text-white/88 transition-colors duration-200 hover:bg-white/10 hover:text-white focus-visible:outline-white', slim && 'justify-center px-0')}><I className="size-4.5 shrink-0" aria-hidden /><span className={cx(slim && 'sr-only')}>{l}</span></button>)}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print sticky top-0 z-30 flex min-h-(--bar) glass items-center gap-2 border-b border-line/70 px-4 sm:px-6 short:static short:pr-[max(1.5rem,env(safe-area-inset-right))]">
          <Link to="/" className="sway-host -ml-1 flex min-h-11 items-center px-1 lg:hidden" aria-label="Studio home"><HangerIcon sway={16} className="w-9 text-accent" /></Link>
          <button type="button" onClick={() => setSearch(true)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line-strong/70 bg-surface/80 px-3 text-left text-ink-2 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-lift sm:max-w-sm touch:min-h-11"><Search className="size-4 shrink-0" aria-hidden /><span className="flex-1 truncate">Search</span><kbd className="hidden rounded bg-sunk px-1.5 text-xs font-semibold sm:inline touch:hidden">Ctrl K</kbd></button>
          <div className="ml-auto flex items-center gap-1.5"><TimerButton /><QuickAdd /></div>
        </div>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-[calc(var(--dock)+2.5rem)] outline-none sm:px-6 sm:pt-6 lg:pb-12 short:pt-3 short:pr-[max(1.5rem,env(safe-area-inset-right))]"><ErrorBoundary key={page} at={pathname}><Suspense fallback={<Spinner />}><div className="page-in"><Outlet /></div></Suspense></ErrorBoundary></main>
      </div>
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 glass isolate grid grid-cols-5 border-t border-line/70 pb-[env(safe-area-inset-bottom)] lg:hidden short:top-0 short:right-auto short:w-(--side) short:grid-cols-1 short:border-t-0 short:border-r short:pb-0 short:pl-[env(safe-area-inset-left)]">
        <Pill on="[aria-current=page], [data-here]" className="-z-1 [background:radial-gradient(3.2rem_2.2rem_at_50%_45%,var(--blush),transparent)]" />
        {phone.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-200 short:min-h-0', isActive ? 'text-accent' : 'text-ink-2')}>{({ isActive }) => <><n.icon className={cx('size-5 transition-transform duration-300 ease-spring', isActive && '-translate-y-0.5 scale-112')} aria-hidden />{n.label}</>}</NavLink>)}
        <button type="button" data-here={under || undefined} onClick={() => setMore(true)} className={cx('flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-200 short:min-h-0', under ? 'text-accent' : 'text-ink-2')}><MenuIcon className={cx('size-5 transition-transform duration-300 ease-spring', under && '-translate-y-0.5 scale-112')} aria-hidden />More</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="Everything" size="sm"><div className="stagger grid grid-cols-2 gap-2">
        {ALL_NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMore(false)} className={({ isActive }) => cx('flex min-h-12 items-center gap-2.5 rounded-lg px-3 font-semibold', isActive ? 'bg-wine text-on-wine' : 'bg-sunk')}><n.icon className="size-4.5 shrink-0" aria-hidden />{n.label}</NavLink>)}
        {!installed && <button type="button" onClick={() => { setMore(false); if (offer) void install(); else navigate('/settings?section=preferences') }} className="flex min-h-12 items-center gap-2.5 rounded-lg bg-sunk px-3 text-left leading-tight font-semibold"><Smartphone className="size-4.5 shrink-0" aria-hidden />Get the app</button>}
        <button type="button" onClick={() => void signOut()} className="flex min-h-12 items-center gap-2.5 rounded-lg bg-sunk px-3 font-semibold"><LogOut className="size-4.5" aria-hidden />Sign out</button>
      </div></Dialog>
      <SearchPalette open={search} close={() => setSearch(false)} />
    </div>
  )
}

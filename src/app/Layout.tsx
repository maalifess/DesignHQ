import { LogOut, Menu as MenuIcon, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth, useProfile } from '@/lib/auth'
import { startLiveSync } from '@/lib/db'
import { upgradeLegacyImages } from '@/lib/legacy'
import { useTheme } from '@/lib/theme'
import { cx, Dialog, HangerIcon, IconButton, Spinner } from '@/ui'
import { ErrorBoundary } from './ErrorBoundary'
import { ALL_NAV, NAV, SETTINGS, type NavItem } from './navItems'
import { QuickAdd } from './QuickAdd'
import { SearchPalette } from './SearchPalette'
import { TimerButton } from './Timer'

const Item = ({ n, slim }: { n: NavItem; slim?: boolean }) => (
  <NavLink to={n.to} end={n.end} title={slim ? n.label : undefined} className={({ isActive }) => cx('flex min-h-10 items-center gap-3 rounded-md px-3 font-medium transition-colors focus-visible:outline-white', slim && 'justify-center px-0', isActive ? 'bg-white text-[#7a0c26]' : 'text-white/88 hover:bg-white/12 hover:text-white')}>
    <n.icon className="size-4.5 shrink-0" aria-hidden />{slim ? <span className="sr-only">{n.label}</span> : n.label}
  </NavLink>
)
export function Layout() {
  const { signOut } = useAuth()
  const { name } = useProfile()
  const { pathname } = useLocation()
  const theme = useTheme()
  const [slim, setSlimState] = useState(() => localStorage.getItem('atelier-slim') === '1')
  const [search, setSearch] = useState(false), [more, setMore] = useState(false)
  const setSlim = (v: boolean) => { setSlimState(v); localStorage.setItem('atelier-slim', v ? '1' : '0') }
  useEffect(() => { const stop = startLiveSync(); void upgradeLegacyImages().catch(() => {}); return stop }, [])
  useEffect(() => { setMore(false); window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch((s) => !s) } }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  const dark = document.documentElement.dataset.theme === 'dark'
  const toggleTheme = () => theme.set(dark ? 'light' : 'dark')
  const phone = ALL_NAV.filter((n) => ['/', '/collections', '/sketchbook', '/planner'].includes(n.to))
  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-50 rounded-md bg-surface px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className={cx('no-print sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto bg-[#7a0c26] text-white lg:flex dark:bg-[#4f0b1e]', slim ? 'w-17 px-2.5' : 'w-58 px-3')}>
        <Link to="/" className={cx('mt-4 mb-4 flex items-center gap-3 rounded-md focus-visible:outline-white', slim ? 'justify-center' : 'px-2')} aria-label={`${name}’s Atelier, home`}><HangerIcon className="w-9 shrink-0" />{!slim && <span className="font-display text-xl leading-none font-bold">{name}’s<br />Atelier</span>}</Link>
        <nav aria-label="Main" className="flex-1 space-y-4 pb-4">{NAV.map((g, i) => <div key={i} className="space-y-0.5">{g.heading && !slim && <p className="px-3 pb-1 text-sm text-white/70">{g.heading}</p>}{g.items.map((n) => <Item key={n.to} n={n} slim={slim} />)}</div>)}</nav>
        <div className="space-y-0.5 border-t border-white/20 py-3"><Item n={SETTINGS} slim={slim} />
          {[{ l: slim ? 'Widen menu' : 'Narrow menu', I: slim ? PanelLeftOpen : PanelLeftClose, f: () => setSlim(!slim) }, { l: 'Sign out', I: LogOut, f: () => void signOut() }].map(({ l, I, f }) => <button key={l} type="button" title={slim ? l : undefined} onClick={f} className={cx('flex min-h-10 w-full items-center gap-3 rounded-md px-3 font-medium text-white/88 hover:bg-white/12 focus-visible:outline-white', slim && 'justify-center px-0')}><I className="size-4.5 shrink-0" aria-hidden /><span className={cx(slim && 'sr-only')}>{l}</span></button>)}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-line bg-paper px-4 sm:px-6">
          <Link to="/" className="mr-1 lg:hidden" aria-label="Studio home"><HangerIcon className="w-9 text-accent" /></Link>
          <button type="button" onClick={() => setSearch(true)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line-strong/70 bg-surface px-3 text-left text-ink-2 hover:border-line-strong sm:max-w-sm"><Search className="size-4 shrink-0" aria-hidden /><span className="flex-1 truncate">Search</span><kbd className="hidden rounded bg-sunk px-1.5 text-xs font-semibold sm:inline">Ctrl K</kbd></button>
          <div className="ml-auto flex items-center gap-1.5"><TimerButton /><span className="hidden sm:block"><IconButton icon={dark ? Sun : Moon} label={dark ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme} /></span><QuickAdd /></div>
        </div>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-28 outline-none sm:px-6 lg:pb-12"><ErrorBoundary key={pathname}><Suspense fallback={<Spinner />}><Outlet /></Suspense></ErrorBoundary></main>
      </div>
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {phone.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold', isActive ? 'text-accent' : 'text-ink-2')}><n.icon className="size-5" aria-hidden />{n.label}</NavLink>)}
        <button type="button" onClick={() => setMore(true)} className="flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-semibold text-ink-2"><MenuIcon className="size-5" aria-hidden />More</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="Everything" size="sm"><div className="grid grid-cols-2 gap-2">
        {ALL_NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMore(false)} className={({ isActive }) => cx('flex min-h-12 items-center gap-2.5 rounded-lg px-3 font-semibold', isActive ? 'bg-wine text-on-wine' : 'bg-sunk')}><n.icon className="size-4.5 shrink-0" aria-hidden />{n.label}</NavLink>)}
        <button type="button" onClick={toggleTheme} className="flex min-h-12 items-center gap-2.5 rounded-lg bg-sunk px-3 font-semibold">{dark ? <Sun className="size-4.5" aria-hidden /> : <Moon className="size-4.5" aria-hidden />}{dark ? 'Light theme' : 'Dark theme'}</button>
        <button type="button" onClick={() => void signOut()} className="flex min-h-12 items-center gap-2.5 rounded-lg bg-sunk px-3 font-semibold"><LogOut className="size-4.5" aria-hidden />Sign out</button>
      </div></Dialog>
      <SearchPalette open={search} close={() => setSearch(false)} />
    </div>
  )
}

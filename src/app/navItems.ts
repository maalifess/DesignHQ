import { BookOpen, CalendarDays, Calculator, Images, LayoutDashboard, NotebookPen, PencilRuler, Ruler, Scissors, Settings, Shirt, ShoppingBag } from 'lucide-react'
import type { Icon } from '@/ui'
export interface NavItem { to: string; label: string; icon: Icon; end?: boolean }
export const NAV: { heading?: string; items: NavItem[] }[] = [
  { items: [{ to: '/', label: 'Studio', icon: LayoutDashboard, end: true }, { to: '/collections', label: 'Collections', icon: Shirt }, { to: '/planner', label: 'Planner', icon: CalendarDays }] },
  { heading: 'Design', items: [{ to: '/sketchbook', label: 'Sketchbook', icon: PencilRuler }, { to: '/boards', label: 'Mood boards', icon: Images }, { to: '/notes', label: 'Notes', icon: NotebookPen }] },
  { heading: 'Make', items: [{ to: '/patterns', label: 'Patterns', icon: Scissors }, { to: '/fit-book', label: 'Fit book', icon: Ruler }, { to: '/materials', label: 'Materials', icon: ShoppingBag }, { to: '/tools', label: 'Calculators', icon: Calculator }] },
  { heading: 'Show', items: [{ to: '/portfolio', label: 'Portfolio', icon: BookOpen }] },
]
export const SETTINGS: NavItem = { to: '/settings', label: 'Settings', icon: Settings }
export const ALL_NAV = [...NAV.flatMap((g) => g.items), SETTINGS]

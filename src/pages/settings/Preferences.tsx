import { Monitor, Moon, Sun } from 'lucide-react'
import { useProfile } from '@/lib/auth'
import { measure, money } from '@/lib/format'
import { useTheme } from '@/lib/theme'
import { ErrorState, Field, Panel, Segmented, Select, Skeleton } from '@/ui'

const CURRENCIES: [code: string, name: string][] = [['PKR', 'Pakistani rupee'], ['AED', 'UAE dirham'], ['AUD', 'Australian dollar'], ['BDT', 'Bangladeshi taka'], ['CAD', 'Canadian dollar'], ['CNY', 'Chinese yuan'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['INR', 'Indian rupee'], ['JPY', 'Japanese yen'], ['QAR', 'Qatari riyal'], ['SAR', 'Saudi riyal'], ['TRY', 'Turkish lira'], ['USD', 'US dollar']]
export function Preferences() {
  const theme = useTheme()
  const { profile, loading, save, units, currency } = useProfile()
  if (loading) return <Skeleton className="h-80" />
  if (!profile) return <ErrorState message="Your preferences could not be opened. Reload the page to try again." />
  return (
    <Panel className="divide-y divide-line py-1!">
      <Choice title="Theme" note="For this device only."><Segmented label="Theme" value={theme.choice} onChange={theme.set} options={[{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'Match device', icon: Monitor }]} /></Choice>
      <Choice title="Measurements" note={`A 64 cm waist reads ${measure(64, units)}.`}><Segmented label="Measurements" value={units} onChange={(v) => void save({ units: v })} options={[{ value: 'cm', label: 'Centimetres' }, { value: 'in', label: 'Inches' }]} /></Choice>
      <Choice title="Week starts on" note="Used by the planner."><Segmented label="Week starts on" value={String(profile.week_starts_on) as '0' | '1' | '6'} onChange={(v) => void save({ week_starts_on: Number(v) })} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }, { value: '6', label: 'Saturday' }]} /></Choice>
      <div className="py-4"><Field label="Currency" hint={`Prices and budgets look like ${money(1250, currency)}. Changing this does not convert amounts you have already entered.`} className="max-w-sm"><Select value={currency} onChange={(e) => void save({ currency: e.target.value })}>{!CURRENCIES.some(([c]) => c === currency) && <option value={currency}>{currency}</option>}{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</Select></Field></div>
    </Panel>
  )
}
const Choice = ({ title, note, children }: { title: string; note: string; children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-4"><div><h2 className="font-semibold">{title}</h2><p className="text-sm text-ink-2">{note}</p></div>{children}</div>

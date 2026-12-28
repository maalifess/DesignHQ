import { ArrowLeftRight, CircleDashed, CircleDot, Grid2x2, Rows3, Tag } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { Pill } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { cx, PageHeader, Skeleton, type Icon } from '@/ui'
import { Converter, FabricNeeded, GarmentPrice } from './tools/planning'
import { ButtonSpacing, CircleSkirt, GathersAndPleats } from './tools/sewing'

const CALCS = [['skirt', 'Circle skirt', CircleDashed], ['pleats', 'Gathers and pleats', Rows3], ['fabric', 'Fabric needed', Grid2x2], ['price', 'Garment price', Tag], ['convert', 'Converter', ArrowLeftRight], ['buttons', 'Button spacing', CircleDot]] as const satisfies readonly (readonly [string, string, Icon])[]
type Calc = (typeof CALCS)[number][0]

export default function Tools() {
  useTitle('Calculators')
  const { profile, loading, units } = useProfile()
  const [params, setParams] = useSearchParams()
  const calc: Calc = CALCS.find(([id]) => id === params.get('calc'))?.[0] ?? 'skirt'
  return (<>
    <PageHeader title="Calculators" description={`Quick sums for the cutting table, in ${units === 'cm' ? 'centimetres' : 'inches'}. Change units in Settings.`} />
    <div className="grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <nav aria-label="Calculators" className="relative isolate grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:sticky lg:top-22 lg:grid-cols-1"><Pill on="[aria-current=page]" className="btn-wine -z-1 rounded-lg bg-wine" />
        {CALCS.map(([id, label, I]) => <button key={id} type="button" aria-current={id === calc ? 'page' : undefined} onClick={() => setParams({ calc: id }, { replace: true })} className={cx('flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left leading-tight font-semibold transition-colors duration-200', id === calc ? 'text-on-wine' : 'bg-surface hover:bg-sunk lg:bg-transparent')}><I className="size-4.5 shrink-0" aria-hidden />{label}</button>)}
      </nav>
      <div key={calc} className="enter min-w-0">{loading && !profile ? <Skeleton className="h-96" />
        : calc === 'skirt' ? <CircleSkirt key={units} units={units} /> : calc === 'pleats' ? <GathersAndPleats key={units} units={units} /> : calc === 'fabric' ? <FabricNeeded key={units} units={units} />
        : calc === 'price' ? <GarmentPrice /> : calc === 'convert' ? <Converter units={units} /> : <ButtonSpacing key={units} units={units} />}</div>
    </div>
  </>)
}

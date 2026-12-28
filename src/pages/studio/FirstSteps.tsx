import { Check, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useProfile } from '@/lib/auth'
import { useRows } from '@/lib/db'
import type { About } from '@/lib/types'
import { Button, cx, IconButton } from '@/ui'

/** What she asked the studio to keep an eye on, each with one small thing to begin with. */
export function FirstSteps() {
  const { about, save } = useProfile()
  if (!about.focus?.length || about.steps_hidden) return null
  return <Steps focus={about.focus} hide={() => void save({ about: { ...about, steps_hidden: true } })} />
}
function Steps({ focus, hide }: { focus: NonNullable<About['focus']>; hide: () => void }) {
  const collections = useRows('projects'), dates = useRows('deadlines'), sketches = useRows('sketches'), boards = useRows('moodboards')
  const fits = useRows('fit_profiles'), materials = useRows('materials'), pieces = useRows('portfolio_pieces')
  const all = [
    { id: 'collection', label: 'Hang up a collection', note: 'Everything else can belong to it', to: '/collections?new=1', from: collections },
    { id: 'dates', label: 'Put a date on the calendar', note: 'A deadline, a class or a fitting', to: '/planner?tab=calendar&new=1', from: dates },
    { id: 'sketches', label: 'Draw something small', note: 'It saves as you draw', to: '/sketchbook/new', from: sketches },
    { id: 'boards', label: 'Pin up a mood board', note: 'Drop in a few pictures you love', to: '/boards?new=1', from: boards },
    { id: 'fit', label: 'Write down measurements', note: 'Yours, or someone you sew for', to: '/fit-book?new=1', from: fits },
    { id: 'money', label: 'List something to buy', note: 'The studio adds up what it costs', to: '/materials?new=1', from: materials },
    { id: 'portfolio', label: 'Add a portfolio piece', note: 'Nobody sees it until you publish', to: '/portfolio?new=1', from: pieces },
  ].filter((s) => s.id === 'collection' || focus.includes(s.id))
  // Waits for everything, so a step never shows as undone and then ticks itself.
  if (all.some((s) => s.from.loading || s.from.error)) return null
  const steps = all.map((s) => ({ ...s, done: s.from.rows.length > 0 })), done = steps.filter((s) => s.done).length, complete = done === steps.length
  return (
    <section aria-labelledby="first-steps" className="enter rounded-3xl border border-line bg-surface px-5 pt-5 pb-5 shadow-soft sm:px-7">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="first-steps" className="font-display text-xl font-bold">{complete ? 'Every button is sewn on' : 'First stitches'}</h2><p className="mt-0.5 text-ink-2">{complete ? 'You’ve tried everything you asked for. The studio is yours now.' : `${done} of ${steps.length} sewn on. Do them in any order.`}</p></div>
        {complete ? <Button size="sm" variant="primary" onClick={hide}>Put this away</Button> : <IconButton icon={X} label="Hide the first steps" onClick={hide} />}
      </div>
      <ul className="stagger mt-4 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">{steps.map((s) => {
        const inner = <><Sewn on={s.done} /><span className="min-w-0"><span className={cx('block font-semibold', s.done ? 'text-ink-2' : 'group-hover:underline')}>{s.label}{s.done && <span className="sr-only">, done</span>}</span><span className="block text-sm text-ink-2">{s.note}</span></span></>
        return <li key={s.id}>{s.done ? <div className="flex items-center gap-3.5 py-2.5">{inner}</div> : <Link to={s.to} className="group -mx-2 flex items-center gap-3.5 rounded-xl px-2 py-2.5 transition-colors duration-200 hover:bg-sunk/70">{inner}</Link>}</li>
      })}</ul>
    </section>
  )
}
/** A button once it is done; until then, the chalk mark where it will go. */
const Sewn = ({ on }: { on: boolean }) => on
  ? <span aria-hidden className="pop-in flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-[#8a6a00]/60 bg-tape text-[#2a1019] shadow-soft"><Check className="size-4.5" strokeWidth={3} /></span>
  : <span aria-hidden className="grid size-9 shrink-0 grid-cols-2 place-content-center gap-1 rounded-full border-2 border-dashed border-chalk/70 px-2.5 transition-[rotate,scale] duration-400 ease-spring group-hover:scale-110 group-hover:rotate-45">{[0, 1, 2, 3].map((i) => <i key={i} className="size-1 justify-self-center rounded-full bg-chalk/70" />)}</span>

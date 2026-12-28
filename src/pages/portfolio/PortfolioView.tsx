import { Fragment, useEffect, useMemo, useState } from 'react'
import { useHangIn } from '@/lib/motion'
import type { PortfolioImage } from '@/lib/types'
import { cx, HangerIcon } from '@/ui'
import { cleanEmail, instagramHandle } from './links'
import { PublicImage } from './PublicImage'
import { Viewer, type ViewerPicture } from './Viewer'

export interface PublicPiece { id: string; title: string; description: string | null; year: number | null; credits: string | null; images: PortfolioImage[] }
export interface PublicData { title: string | null; name: string | null; bio: string | null; email: string | null; instagram: string | null; university: string | null; pieces: PublicPiece[] }

/** Her page as visitors see it: the pieces hang on a rail, then each one gets a spread. */
export function PortfolioView({ data }: { data: PublicData }) {
  const title = data.title?.trim() || data.name?.trim() || 'Portfolio'
  const name = data.name?.trim() || title
  const email = cleanEmail(data.email), insta = instagramHandle(data.instagram)
  const pieces = useMemo(() => data.pieces.map((p) => ({ ...p, images: (Array.isArray(p.images) ? p.images : []).filter((i) => i?.path).map((i, n, all) => ({ path: i.path, alt: i.alt?.trim() || (all.length > 1 ? `${p.title}, picture ${n + 1}` : p.title) })) })), [data.pieces])
  const pictures = useMemo<ViewerPicture[]>(() => pieces.flatMap((p) => p.images.map((i) => ({ ...i, title: p.title }))), [pieces])
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => { document.title = title.toLowerCase().includes(name.toLowerCase()) ? title : `${title} by ${name}` }, [title, name])
  useEffect(() => { const page = document.documentElement; page.style.scrollBehavior = 'smooth'; return () => { page.style.scrollBehavior = '' } }, [])
  const show = (path: string) => setOpen(pictures.findIndex((p) => p.path === path))
  const lastIsWine = pieces.length > 0 && isWine(pieces.length - 1)
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-paper">
      <a href="#work" className="sr-only z-50 rounded-md bg-surface px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to the work</a>
      <header id="top" className="marking-paper">
        <div className="mx-auto max-w-[92rem] px-5 pt-6 sm:px-10 sm:pt-10">
          <h1 className={cx('font-display leading-[0.88] font-bold tracking-[-0.025em] text-accent [overflow-wrap:anywhere]', title.length > 34 ? 'text-[clamp(2.25rem,6.5vw,5.5rem)]' : title.length > 18 ? 'text-[clamp(2.75rem,9.5vw,8.5rem)]' : 'text-[clamp(3.5rem,14vw,13rem)]')}>{title.split(/\s+/).map((word, n) => <Fragment key={n}>{n > 0 && ' '}<span style={{ transitionDelay: `${Math.min(n, 6) * 80}ms` }} className="inline-block max-w-full origin-bottom-left transition-[translate,rotate,opacity] duration-700 ease-out starting:translate-y-[0.32em] starting:rotate-2 starting:opacity-0">{word}</span></Fragment>)}</h1>
          <div className="mt-6 grid gap-x-10 gap-y-4 sm:mt-8 lg:grid-cols-12">
            {data.bio?.trim() && <p className="enter max-w-[52ch] [animation-delay:160ms] text-lg leading-relaxed whitespace-pre-line sm:text-xl lg:col-span-7">{data.bio.trim()}</p>}
            <div className="enter text-ink-2 [animation-delay:240ms] lg:col-span-4 lg:col-start-9">
              {name !== title && <p className="text-lg font-semibold text-ink">{name}</p>}
              {data.university?.trim() && <p>{data.university.trim()}</p>}
              {(email || insta) && <a href="#contact" className="mt-1 inline-flex min-h-10 items-center font-semibold text-accent underline decoration-2 underline-offset-4 transition-[text-underline-offset] duration-200 hover:underline-offset-8">Get in touch</a>}
            </div>
          </div>
        </div>
        {pieces.length > 1 ? <Rail pieces={pieces} /> : <div className="h-12 sm:h-16" />}
      </header>
      <main id="work" tabIndex={-1} className="flex-1 outline-none">
        {pieces.map((p, i) => <Spread key={p.id} piece={p} index={i} show={show} />)}
        {!pieces.length && <div className="sway-host enter mx-auto max-w-[92rem] px-5 pb-24 [animation-delay:320ms] sm:px-10"><HangerIcon sway={14} className="w-16 text-accent" /><p className="mt-5 max-w-md font-display text-3xl font-bold">New work is being hung.</p><p className="mt-2 text-ink-2">There is nothing on the rail yet. Come back soon.</p></div>}
      </main>
      <footer id="contact" className={lastIsWine || !pieces.length ? 'border-t border-line' : 'bg-[#7a0c26] text-white dark:bg-[#4f0b1e]'}>
        <div className="mx-auto max-w-[92rem] px-5 py-14 sm:px-10 sm:py-24">
          {(email || insta) && <>
            <h2 className="font-display text-[clamp(2.25rem,6vw,5rem)] leading-none font-bold">Get in touch</h2>
            <ul className="mt-7 space-y-2 text-[clamp(1.125rem,2.6vw,2rem)]">
              {email && <li><a href={`mailto:${email}`} className={LINK}>{email}</a></li>}
              {insta && <li><a href={`https://www.instagram.com/${insta}/`} target="_blank" rel="noopener noreferrer" className={LINK}>@{insta} on Instagram</a></li>}
            </ul>
          </>}
          <div className={cx('flex flex-wrap items-center justify-between gap-4', (email || insta) && 'mt-14')}><p className="sway-host flex items-center gap-3 font-semibold"><HangerIcon sway={14} className="w-8" />{name}</p>{pieces.length > 1 && <a href="#top" className={LINK}>Back to the top</a>}</div>
        </div>
      </footer>
      {open !== null && open >= 0 && <Viewer pictures={pictures} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}
const LINK = 'inline-flex min-h-10 items-center underline decoration-1 underline-offset-[0.25em] [overflow-wrap:anywhere] transition-[text-decoration-thickness,text-underline-offset] duration-200 hover:decoration-3 hover:underline-offset-[0.32em]'
const isWine = (i: number) => i % 3 === 1
const SHADOW = '[filter:drop-shadow(0_1px_1px_rgb(var(--shade)/0.4))_drop-shadow(0_12px_12px_rgb(var(--shade)/0.18))]'

function Rail({ pieces }: { pieces: PublicPiece[] }) {
  return (
    <nav aria-label="Pieces" className="relative mt-12 sm:mt-16">
      <div aria-hidden className="tape-in absolute inset-x-0 top-3 h-2.5 rounded-full shadow-lift" style={{ background: 'linear-gradient(var(--rail-hi), var(--rail-lo))' }} />
      <ul className="relative flex snap-x scroll-px-5 gap-5 overflow-x-auto px-5 pb-12 sm:gap-8 sm:px-10 sm:pb-16">
        {pieces.map((p, i) => <Hung key={p.id} piece={p} order={i} className={pieces.length < 5 ? 'sm:w-60' : 'sm:w-44'} />)}
      </ul>
    </nav>
  )
}
/** One garment on the rail. It slides in and swings to rest, and swings again when the pointer passes. */
function Hung({ piece: p, order, className }: { piece: PublicPiece; order: number; className: string }) {
  const cloth = useHangIn<HTMLSpanElement>(order)
  return (
    <li style={{ animationDelay: `${Math.min(order, 8) * 60}ms` }} className={cx('hang-in w-34 shrink-0 snap-start first:ml-auto last:mr-auto', className)}>
      <a href={`#piece-${p.id}`} className="sway-host group block rounded-lg text-center">
        <span ref={cloth} data-sway="5" className="sway block"><HangerIcon className="relative mx-auto w-20 text-ink-2 sm:w-28" /><span className={cx('relative -mt-5 block aspect-[3/4] sm:-mt-7', SHADOW)}><span className="garment drape block size-full overflow-hidden bg-wine">{p.images[0] && <PublicImage path={p.images[0].path} alt="" eager sizes="15rem" className="size-full object-cover transition-[scale] duration-500 ease-out group-hover:scale-104" />}</span></span></span>
        <span className="mt-4 block font-display text-lg leading-tight font-bold decoration-2 underline-offset-4 [overflow-wrap:anywhere] group-hover:underline">{p.title}</span>
      </a>
    </li>
  )
}

/** One piece. The text stays in view beside the pictures on wide screens; sides and cloth alternate. */
function Spread({ piece, index, show }: { piece: PublicPiece; index: number; show: (path: string) => void }) {
  const [lead, ...rest] = piece.images
  const flip = index % 2 === 1, wine = isWine(index)
  return (
    <article id={`piece-${piece.id}`} aria-labelledby={`t-${piece.id}`} className={cx(wine ? 'bg-[#7a0c26] text-white dark:bg-[#4f0b1e]' : 'bg-paper', !wine && index > 0 && !isWine(index - 1) && 'border-t border-line')}>
      <div className="mx-auto grid max-w-[92rem] items-start gap-x-12 gap-y-7 px-5 py-14 sm:px-10 sm:py-20 lg:grid-cols-12 lg:py-28">
        {lead && <div className={cx('lg:col-span-7 lg:row-start-1', flip ? 'lg:col-start-6' : 'lg:col-start-1')}><Shot image={lead} show={show} wine={wine} sizes="(min-width: 1024px) 55vw, 95vw" eager={index === 0} /></div>}
        <div className={cx('min-w-0', lead ? 'lg:sticky lg:top-12 lg:row-span-2 lg:row-start-1' : 'lg:col-span-8', lead && (flip ? 'lg:col-span-4 lg:col-start-1' : 'lg:col-span-4 lg:col-start-9'))}>
          <h2 id={`t-${piece.id}`} className={cx('font-display text-[clamp(2.25rem,4.4vw,4.25rem)] leading-[0.95] font-bold tracking-[-0.015em] [overflow-wrap:anywhere]', !wine && 'text-accent')}>{piece.title}</h2>
          {piece.year && <p className="mt-3 font-display text-xl tabular-nums">{piece.year}</p>}
          {piece.description?.trim() && <p className="mt-5 max-w-[46ch] text-lg leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{piece.description.trim()}</p>}
          {piece.credits?.trim() && <p className={cx('mt-6 max-w-[46ch] border-t pt-4 text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]', wine ? 'border-white/35 text-white/85' : 'border-line-strong text-ink-2')}>{piece.credits.trim()}</p>}
        </div>
        {rest.length > 0 && <div className={cx('grid grid-cols-2 items-start gap-3 sm:gap-5 lg:col-span-7 lg:row-start-2', flip ? 'lg:col-start-6' : 'lg:col-start-1')}>
          {rest.map((im, i) => { const wide = rest.length % 2 === 1 && i === rest.length - 1; return <div key={im.path} className={cx(wide && 'col-span-2', !wide && i % 2 === 1 && 'mt-10 sm:mt-20')}><Shot image={im} show={show} wine={wine} sizes={wide ? '(min-width: 1024px) 55vw, 95vw' : '(min-width: 1024px) 27vw, 48vw'} /></div> })}
        </div>}
      </div>
    </article>
  )
}
function Shot({ image, show, sizes, eager, wine }: { image: PortfolioImage; show: (path: string) => void; sizes: string; eager?: boolean; wine: boolean }) {
  const [ratio, setRatio] = useState<number | null>(null)
  return (
    // The reveal is a clip, which would cut off the focus ring and could be caught half open on paper, so it is off for both.
    <div className="unveil has-focus-visible:animate-none! print:animate-none!">
      <button type="button" title="View larger" data-shot={image.path} onClick={() => show(image.path)} className={cx('group block w-full cursor-zoom-in overflow-hidden', wine ? 'bg-white/10 focus-visible:outline-white' : 'bg-sunk')} style={{ aspectRatio: Math.min(2.4, Math.max(0.5, ratio ?? 0.75)) }}>
        <PublicImage path={image.path} alt={image.alt} eager={eager} sizes={sizes} onShape={setRatio} className="size-full object-cover transition-[scale] duration-700 ease-out group-hover:scale-103" />
      </button>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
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
  const show = (path: string) => setOpen(pictures.findIndex((p) => p.path === path))
  const lastIsWine = pieces.length > 0 && isWine(pieces.length - 1)
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-paper">
      <a href="#work" className="sr-only z-50 rounded-md bg-surface px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to the work</a>
      <header id="top" className="marking-paper">
        <div className="mx-auto max-w-[92rem] px-5 pt-6 sm:px-10 sm:pt-10">
          <h1 className={cx('font-display leading-[0.88] font-bold tracking-[-0.025em] text-accent [overflow-wrap:anywhere]', title.length > 34 ? 'text-[clamp(2.25rem,6.5vw,5.5rem)]' : title.length > 18 ? 'text-[clamp(2.75rem,9.5vw,8.5rem)]' : 'text-[clamp(3.5rem,14vw,13rem)]')}>{title}</h1>
          <div className="mt-6 grid gap-x-10 gap-y-4 sm:mt-8 lg:grid-cols-12">
            {data.bio?.trim() && <p className="max-w-[52ch] text-lg leading-relaxed whitespace-pre-line sm:text-xl lg:col-span-7">{data.bio.trim()}</p>}
            <div className="text-ink-2 lg:col-span-4 lg:col-start-9">
              {name !== title && <p className="text-lg font-semibold text-ink">{name}</p>}
              {data.university?.trim() && <p>{data.university.trim()}</p>}
              {(email || insta) && <a href="#contact" className="mt-1 inline-flex min-h-10 items-center font-semibold text-accent underline decoration-2 underline-offset-4">Get in touch</a>}
            </div>
          </div>
        </div>
        {pieces.length > 1 ? <Rail pieces={pieces} /> : <div className="h-12 sm:h-16" />}
      </header>
      <main id="work" tabIndex={-1} className="flex-1 outline-none">
        {pieces.map((p, i) => <Spread key={p.id} piece={p} index={i} show={show} />)}
        {!pieces.length && <div className="mx-auto max-w-[92rem] px-5 pb-24 sm:px-10"><HangerIcon className="w-16 text-accent" /><p className="mt-5 max-w-md font-display text-3xl font-bold">New work is being hung.</p><p className="mt-2 text-ink-2">There is nothing on the rail yet. Come back soon.</p></div>}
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
          <div className={cx('flex flex-wrap items-center justify-between gap-4', (email || insta) && 'mt-14')}><p className="flex items-center gap-3 font-semibold"><HangerIcon className="w-8" />{name}</p>{pieces.length > 1 && <a href="#top" className={LINK}>Back to the top</a>}</div>
        </div>
      </footer>
      {open !== null && open >= 0 && <Viewer pictures={pictures} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}
const LINK = 'inline-flex min-h-10 items-center underline decoration-1 underline-offset-[0.25em] [overflow-wrap:anywhere] hover:decoration-3'
const isWine = (i: number) => i % 3 === 1

function Rail({ pieces }: { pieces: PublicPiece[] }) {
  return (
    <nav aria-label="Pieces" className="relative mt-12 sm:mt-16">
      <div aria-hidden className="absolute inset-x-0 top-3 h-2.5 rounded-full shadow-lift" style={{ background: 'linear-gradient(var(--rail-hi), var(--rail-lo))' }} />
      <ul className="relative flex snap-x scroll-px-5 gap-5 overflow-x-auto px-5 pb-12 sm:gap-8 sm:px-10 sm:pb-16">
        {pieces.map((p) => (
          <li key={p.id} className={cx('w-34 shrink-0 snap-start first:ml-auto last:mr-auto', pieces.length < 5 ? 'sm:w-60' : 'sm:w-44')}>
            <a href={`#piece-${p.id}`} className="sway group block rounded-lg text-center">
              <HangerIcon className="relative mx-auto w-20 text-ink-2 sm:w-28" />
              <span className="garment relative -mt-5 block aspect-[3/4] overflow-hidden bg-wine sm:-mt-7">{p.images[0] && <PublicImage path={p.images[0].path} alt="" eager sizes="15rem" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />}</span>
              <span className="mt-3 block font-display text-lg leading-tight font-bold [overflow-wrap:anywhere]">{p.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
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
    <button type="button" title="View larger" onClick={() => show(image.path)} className={cx('block w-full cursor-zoom-in overflow-hidden', wine ? 'bg-white/10 focus-visible:outline-white' : 'bg-sunk')} style={{ aspectRatio: Math.min(2.4, Math.max(0.5, ratio ?? 0.75)) }}>
      <PublicImage path={image.path} alt={image.alt} eager={eager} sizes={sizes} onShape={setRatio} className="size-full object-cover" />
    </button>
  )
}

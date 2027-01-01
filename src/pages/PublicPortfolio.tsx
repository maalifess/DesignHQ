import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useMemo } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useAuth, useProfile } from '@/lib/auth'
import { useRows } from '@/lib/db'
import { useHangIn } from '@/lib/motion'
import { useTitle } from '@/lib/nav'
import { explain, supabase } from '@/lib/supabase'
import { wearDefault } from '@/lib/theme'
import { ErrorState, HangerIcon, LinkButton, Spinner } from '@/ui'
import { PortfolioView, type PublicData } from './portfolio/PortfolioView'

export default function PublicPortfolio() {
  const [params] = useSearchParams()
  const { status } = useAuth()
  useLayoutEffect(wearDefault, [])
  if (params.get('preview') === '1' && status === 'loading') return <Spinner />
  return params.get('preview') === '1' && status === 'ready' ? <Preview /> : <Published />
}
function Published() {
  const slug = (useParams().slug ?? '').trim()
  const q = useQuery({
    queryKey: ['public-portfolio', slug], staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_portfolio', { p_slug: slug })
      if (error) throw error
      return (data ?? null) as PublicData | null
    },
  })
  if (q.isPending) return <Spinner label="Opening the portfolio" />
  if (q.error) return <main className="mx-auto max-w-xl px-5 py-24"><ErrorState message={explain(q.error)} retry={q.refetch} /></main>
  return q.data ? <PortfolioView data={{ ...q.data, pieces: Array.isArray(q.data.pieces) ? q.data.pieces : [] }} /> : <Closed />
}
function Closed() {
  useTitle('Portfolio')
  const hanger = useHangIn<HTMLSpanElement>()
  return (
    <main className="sway-host marking-paper flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <span className="hang-in"><span ref={hanger} data-sway="12" className="sway block"><HangerIcon className="w-24 text-accent" /></span></span>
      <h1 className="enter mt-6 [animation-delay:120ms] max-w-lg font-display text-4xl leading-tight font-bold sm:text-5xl">This portfolio isn’t open right now</h1>
      <p className="enter mt-4 max-w-md text-lg text-ink-2 [animation-delay:200ms]">It may have been taken down for a while, or the address may have a typo. Check the link with the person who sent it to you.</p>
    </main>
  )
}
/** What the page would look like, from her own unpublished work. Only reachable while signed in. */
function Preview() {
  const { profile, loading } = useProfile()
  const pieces = useRows('portfolio_pieces')
  const data = useMemo<PublicData | null>(() => profile && {
    title: profile.portfolio_title || profile.full_name || profile.display_name, name: profile.full_name || profile.display_name, bio: profile.portfolio_bio, email: profile.portfolio_email,
    instagram: profile.portfolio_instagram, university: profile.university, pieces: pieces.rows.filter((p) => p.visible).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)),
  }, [profile, pieces.rows])
  if (pieces.error) return <main className="mx-auto max-w-xl px-5 py-24"><ErrorState message={pieces.error} retry={pieces.retry} /></main>
  if (loading || pieces.loading || !data) return <Spinner />
  return <><div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-tape px-4 py-2 text-center font-semibold text-[#2a1019]">This is a preview. {profile?.portfolio_published ? 'Your page is published.' : 'Only you can see it.'}<LinkButton to="/portfolio" size="sm" className="border-[#2a1019]/40! bg-transparent! text-[#2a1019]! hover:bg-[#2a1019]/10!">Back to editing</LinkButton></div><PortfolioView data={data} /></>
}

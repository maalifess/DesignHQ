import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useRef } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { AuthError, Claim, NewPassword, NotOwner, Offered, SignIn } from '@/app/AuthScreens'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { Layout } from '@/app/Layout'
import { Toaster } from '@/app/Toaster'
import { AuthProvider, useAuth } from '@/lib/auth'
import { queryClient } from '@/lib/db'
import { ConfirmHost, Spinner } from '@/ui'

const Welcome = lazy(() => import('@/pages/welcome/Welcome'))
const Studio = lazy(() => import('@/pages/Studio'))
const Collections = lazy(() => import('@/pages/Collections'))
const Collection = lazy(() => import('@/pages/collection/Collection'))
const Sketchbook = lazy(() => import('@/pages/Sketchbook'))
const SketchEditor = lazy(() => import('@/pages/sketch/SketchEditor'))
const Boards = lazy(() => import('@/pages/Boards'))
const BoardEditor = lazy(() => import('@/pages/board/BoardEditor'))
const Notes = lazy(() => import('@/pages/Notes'))
const Planner = lazy(() => import('@/pages/Planner'))
const Patterns = lazy(() => import('@/pages/Patterns'))
const PatternDetail = lazy(() => import('@/pages/pattern/PatternDetail'))
const FitBook = lazy(() => import('@/pages/FitBook'))
const Materials = lazy(() => import('@/pages/Materials'))
const Tools = lazy(() => import('@/pages/Tools'))
const Portfolio = lazy(() => import('@/pages/Portfolio'))
const Settings = lazy(() => import('@/pages/Settings'))
const PublicPortfolio = lazy(() => import('@/pages/PublicPortfolio'))

function Gate() {
  const { status, welcome } = useAuth()
  const again = useLocation().pathname === '/welcome'
  // While one screen of signing in leads to the next, it stays up until the answer is in.
  const last = useRef(status)
  const show = status === 'loading' && last.current !== 'ready' ? last.current : status
  last.current = show
  switch (show) {
    case 'loading': return <div className="grid min-h-dvh place-items-center"><Spinner label="Opening the studio" /></div>
    case 'signed-out': return <SignIn />
    case 'recovery': return <NewPassword />
    case 'unclaimed': return <Claim />
    case 'offered': return <Offered />
    case 'not-owner': return <NotOwner />
    case 'error': return <AuthError />
    case 'ready': return welcome || again ? <Welcome again={!welcome} /> : <Layout />
  }
}
const OldProject = () => <Navigate to={`/collections/${useParams().id}`} replace />

export default function App() {
  return (
    <QueryClientProvider client={queryClient}><BrowserRouter><ErrorBoundary><AuthProvider>
      <Suspense fallback={<div className="grid min-h-dvh place-items-center"><Spinner /></div>}><Routes>
        <Route path="/p/:slug" element={<PublicPortfolio />} />
        <Route element={<Gate />}>
          <Route index element={<Studio />} />
          <Route path="collections" element={<Collections />} /><Route path="collections/:id" element={<Collection />} />
          <Route path="sketchbook" element={<Sketchbook />} /><Route path="sketchbook/:id" element={<SketchEditor />} />
          <Route path="boards" element={<Boards />} /><Route path="boards/:id" element={<BoardEditor />} />
          <Route path="notes" element={<Notes />} /><Route path="notes/:id" element={<Notes />} />
          <Route path="planner" element={<Planner />} />
          <Route path="patterns" element={<Patterns />} /><Route path="patterns/:id" element={<PatternDetail />} />
          <Route path="fit-book" element={<FitBook />} /><Route path="fit-book/:id" element={<FitBook />} />
          <Route path="materials" element={<Materials />} /><Route path="tools" element={<Tools />} />
          <Route path="portfolio" element={<Portfolio />} /><Route path="settings" element={<Settings />} />
          <Route path="welcome" element={null} />
          <Route path="projects" element={<Navigate to="/collections" replace />} /><Route path="projects/:id" element={<OldProject />} /><Route path="moodboards" element={<Navigate to="/boards" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes></Suspense>
      <ConfirmHost /><Toaster />
    </AuthProvider></ErrorBoundary></BrowserRouter></QueryClientProvider>
  )
}

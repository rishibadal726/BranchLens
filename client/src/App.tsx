import { Component, type ReactNode, lazy, Suspense, useEffect, useState } from 'react'
import { Home } from './pages/Home'
import type { Live } from './api/github'
import './styles/live.css'

const Workspace = lazy(() => import('./pages/Workspace'))
const LiveWorkspace = lazy(() => import('./pages/LiveWorkspace'))
const tabs = ['overview', 'dependencies', 'branches'] as const
export type Tab = (typeof tabs)[number]

class WorkspaceBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="loading">
        <h1>Couldn’t open the workspace</h1>
        <p role="alert">The workspace failed to load. Reload or return home to start a new preview.</p>
        <button className="primary" onClick={() => window.location.reload()}>
          Try again
        </button>
        <a href="#home">Back to BranchLens</a>
      </main>
    )
  }
}

export default function App() {
  const [hash, setHash] = useState(location.hash)
  const [session, setSession] = useState<Live>()
  const [generation, setGeneration] = useState(0)
  function open(live: Live) {
    setSession(live)
    setGeneration((n) => n + 1)
    location.hash = 'live/overview'
  }
  useEffect(() => {
    const update = () => {
      if (!location.hash.startsWith('#live/')) setSession(undefined)
      setHash(location.hash)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const live = hash.startsWith('#live/')
  const tab = tabs.find((t) => hash === (live ? '#live/' : '#') + t)
  useEffect(() => {
    document.title = tab
      ? tab[0].toUpperCase() +
        tab.slice(1) +
        ' · ' +
        (live ? (session?.preview.repo ?? 'Snapshot') : 'Storefront demo') +
        ' · BranchLens'
      : 'BranchLens — Explore GitHub architecture and dependencies'
    window.scrollTo(0, 0)
  }, [tab, live, session])
  if (!tab) return <Home key={hash} open={open} share={hash.startsWith('#share') ? hash : undefined} />
  if (live && !session)
    return (
      <main className="loading">
        <h1>Snapshot expired</h1>
        <p>Source stays in this tab only. Preview the repository again or reopen a share link.</p>
        <a href="#home" className="primary">
          Back to BranchLens
        </a>
      </main>
    )
  return (
    <WorkspaceBoundary>
      <Suspense
        fallback={
          <main className="loading">
            <p role="status">{live ? 'Opening snapshot…' : 'Loading local example…'}</p>
          </main>
        }
      >
        {live && session ? (
          <LiveWorkspace key={generation} live={session} open={open} tab={tab} tabs={tabs} />
        ) : (
          <Workspace tab={tab} tabs={tabs} />
        )}
      </Suspense>
    </WorkspaceBoundary>
  )
}

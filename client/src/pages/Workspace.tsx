import { CodeLine } from '../components/CodeLine'
import { useEffect, useRef, useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { Tab } from '../App'
import { BranchSelect, Brand, Modal } from '../components/Common'
import snapshots from '../data/storefront.json'
import type { Example, Location } from '../types/snapshot'
import { Overview } from './Overview'
import { Dependencies } from './Dependencies'
import { Branches } from './Branches'
import '../styles/workspace.css'

function Source({
  source,
  files,
  close,
}: {
  source: Location
  files: Example['files']
  close: () => void
}) {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    line.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <Modal title={source.path} close={close}>
      <p>Local example · {source.line ? 'Line ' + source.line : 'Full file'}</p>
      <div className="source" tabIndex={0}>
        {files[source.path].split('\n').map((text, i) => (
          <div
            key={i}
            ref={i + 1 === source.line ? line : undefined}
            className={i + 1 === source.line ? 'highlight' : ''}
          >
            <span>{i + 1}</span>
            <CodeLine text={text} />
          </div>
        ))}
      </div>
    </Modal>
  )
}

export type ViewProps = {
  data: Example
  show: (source: Location) => void
}

export default function Workspace({ tab, tabs }: { tab: Tab; tabs: readonly Tab[] }) {
  const [guide, setGuide] = useState(() => {
    try {
      return sessionStorage.getItem('demoGuide') !== 'off'
    } catch {
      return true
    }
  })
  function toggleGuide() {
    setGuide(!guide)
    try {
      sessionStorage.setItem('demoGuide', guide ? 'off' : 'on')
    } catch {
      /* A private browser may block storage. */
    }
  }
  const step = tabs.indexOf(tab)
  const examples: Record<string, Example> = snapshots
  const [branch, setBranch] = useState('main')
  const [source, show] = useState<Location>()
  const data = examples[branch]
  const activeTab = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (document.activeElement !== document.body) activeTab.current?.focus({ preventScroll: true })
    show(undefined)
  }, [tab])
  return (
    <div className="workspace">
      <header>
        <Brand />
        <span className="slash">/</span>
        <div className="repo-name">
          acme <span>/</span> storefront
        </div>
        {tab !== 'branches' && (
          <BranchSelect label="Snapshot" value={branch} names={Object.keys(examples)} set={setBranch} />
        )}
        <button className="badge" onClick={toggleGuide} aria-expanded={guide}>
          {guide ? 'Demo' : 'Demo guide'}
        </button>
        <a href="#home" className="new">
          New repository <Plus />
        </a>
      </header>
      <nav aria-label="Repository">
        {tabs.map((t) => (
          <a
            key={t}
            href={'#' + t}
            aria-current={tab === t ? 'page' : undefined}
            ref={tab === t ? activeTab : undefined}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </a>
        ))}
      </nav>
      {guide && (
        <div className="guide">
          <span>
            <strong>{step + 1}/3</strong>{' '}
            {
              [
                'Select a service or file to see what it does. Then open Dependencies.',
                'Follow the loop icon to a circular dependency. Then open Branches.',
                'Compare branches to see what a proposed change could affect.',
              ][step]
            }
          </span>
          {step < 2 && <a href={'#' + tabs[step + 1]}>Next step →</a>}
          <button onClick={toggleGuide} aria-label="Dismiss guide">
            <X />
          </button>
        </div>
      )}
      <main key={branch}>
        {tab === 'overview' && <Overview data={data} show={show} />}
        {tab === 'dependencies' && <Dependencies data={data} show={show} />}
        {tab === 'branches' && <Branches examples={examples} branch={branch} />}
      </main>
      {source && <Source source={source} files={data.files} close={() => show(undefined)} />}
    </div>
  )
}

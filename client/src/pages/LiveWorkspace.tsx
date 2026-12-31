import { CodeLine } from '../components/CodeLine'
import { useEffect, useRef, useState } from 'react'
import { Plus, ArrowUpRight, Download, Share2 } from 'lucide-react'
import { BranchSelect, Brand, Modal } from '../components/Common'
import { PreviewDialog } from '../components/Preview'
import { branchPage, message, shareLink, sourceUrl, type Live, type Target } from '../api/github'
import { download, report } from '../api/report'
import { LiveOverview } from './LiveOverview'
import { LiveBranches } from './LiveBranches'
import { Dependencies } from './Dependencies'
import type { Location } from '../types/snapshot'
import type { Tab } from '../App'
import '../styles/workspace.css'

type Props = { live: Live; open: (next: Live) => void; tab: Tab; tabs: readonly Tab[] }

function Source({ live, source, close }: { live: Live; source: Location; close: () => void }) {
  const { preview, data } = live
  const highlight = useRef<HTMLDivElement>(null)
  useEffect(() => {
    highlight.current?.scrollIntoView({ block: 'center' })
  }, [])
  const lines = data.files[source.path]?.split(/\r\n?|\n/) ?? []
  const start = Math.max(0, source.line - 50)
  return (
    <Modal title={source.path} close={close}>
      <a className="reference" href={sourceUrl(preview, source)} target="_blank" rel="noreferrer">
        GitHub · {preview.commit.sha.slice(0, 8)} {source.line > 0 && ' · Line ' + source.line}{' '}
        <ArrowUpRight />
      </a>
      <p>
        {lines.length > 120 ? 'Excerpt from the pinned revision' : 'Pinned source'} · {lines.length}{' '}
        lines
      </p>
      <div className="source" tabIndex={0}>
        {lines.slice(start, start + 120).map((line, i) => (
          <div
            key={i}
            ref={i + start + 1 === source.line ? highlight : undefined}
            className={i + start + 1 === source.line ? 'highlight' : ''}
          >
            <span>{i + start + 1}</span>
            <CodeLine text={line} />
          </div>
        ))}
      </div>
    </Modal>
  )
}

function Share({ live, close }: { live: Live; close: () => void }) {
  const url = shareLink(live.preview)
  const [status, setStatus] = useState('')
  return (
    <Modal title="Share this revision" close={close}>
      <p>
        Only the public repository and commit are included. Recipients confirm before fetching and
        choose their own files.
        {import.meta.env.VITE_HOSTED !== 'true' &&
          ' A local link needs BranchLens running at the same address.'}
      </p>
      <input
        className="share-url"
        aria-label="Share link"
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
      />
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setStatus('Link copied.')
          } catch {
            setStatus('Select the link above and copy it manually.')
          }
        }}
      >
        Copy link
      </button>
      <p role="status">{status}</p>
    </Modal>
  )
}

export default function LiveWorkspace({ live, open, tab, tabs }: Props) {
  const { preview: p, result, data } = live
  const partial = report(live).partial
  const limited = live.skipped.find((s) => s.reason.startsWith('GitHub rate limit'))
  const [source, show] = useState<Location>()
  const [sharing, setSharing] = useState(false)
  const [target, setTarget] = useState<Target>()
  const [branches, setBranches] = useState(p.branches)
  const [more, setMore] = useState(p.more)
  const [page, setPage] = useState(2)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const active = useRef<HTMLAnchorElement>(null)
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    show(undefined)
    setSharing(false)
    setTarget(undefined)
    if (document.activeElement !== document.body) active.current?.focus({ preventScroll: true })
  }, [tab])
  async function moreBranches() {
    setLoading(true)
    setError('')
    const controller = new AbortController()
    pending.current = controller
    try {
      const next = await branchPage(p.repo, page, controller.signal)
      setBranches([
        ...branches,
        ...next.branches.filter((b) => !branches.some((other) => other.name === b.name)),
      ])
      setPage(page + 1)
      setMore(next.more)
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }
  function change(branch: string) {
    const selected = branches.find((b) => b.name === branch)!
    setTarget({
      repo: p.repo,
      branch,
      sha: selected.commit.sha,
      selection: branch === p.branch ? Object.keys(data.files) : undefined,
    })
  }
  return (
    <div className="workspace live">
      <header>
        <Brand />
        <span className="slash">/</span>
        <div className="repo-name" title={p.repo}>
          {p.repo.replace('/', ' / ')}
        </div>
        {tab !== 'branches' && (
          <BranchSelect
            label="Snapshot"
            names={branches.map((b) => b.name)}
            value={p.branch}
            set={change}
          />
        )}
        <a href="#home" className="new">
          New repository <Plus />
        </a>
      </header>
      <nav aria-label="Repository">
        {tabs.map((t) => (
          <a
            key={t}
            ref={t === tab ? active : undefined}
            href={'#live/' + t}
            aria-current={tab === t ? 'page' : undefined}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </a>
        ))}
      </nav>
      <div className="revision">
        <a
          href={'https://github.com/' + p.repo + '/commit/' + p.commit.sha}
          target="_blank"
          rel="noreferrer"
          title={p.commit.sha}
        >
          <code>{p.commit.sha.slice(0, 9)}</code> <ArrowUpRight />
        </a>
        <span
          className="badge"
          title="Files submitted out of eligible files. Partial means there are gaps. See Analysis coverage for details."
        >
          {partial ? 'Partial' : 'Snapshot'} · {Object.keys(result.graph.coverage).length}/
          {p.eligible.length} eligible
        </span>
        <button onClick={() => change(p.branch)}>Edit selection</button>
        {more && (
          <button disabled={loading} onClick={moreBranches}>
            {loading ? 'Loading…' : 'Load more branches'}
          </button>
        )}
        <button className="push" onClick={() => download(live)}>
          <Download />
          Export JSON
        </button>
        <button onClick={() => setSharing(true)}>
          <Share2 />
          Share
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {limited && (
        <p className="notice" role="status">
          {limited.reason} {live.skipped.length} files were not read. See Analysis coverage.
        </p>
      )}
      {p.warnings.map((w) => (
        <p key={w} className="notice">
          {w}
        </p>
      ))}
      <main>
        {tab === 'overview' && <LiveOverview live={live} show={show} />}
        {tab === 'dependencies' && <Dependencies data={data} show={show} live partial={partial} />}
        {tab === 'branches' && <LiveBranches live={live} branches={branches} more={more} />}
      </main>
      {source && <Source source={source} live={live} close={() => show(undefined)} />}
      {sharing && <Share live={live} close={() => setSharing(false)} />}
      {target && (
        <PreviewDialog previous={live} target={target} close={() => setTarget(undefined)} open={open} />
      )}
    </div>
  )
}

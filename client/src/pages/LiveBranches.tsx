import { CommitPoint } from '../components/CommitPoint'
import { SnapshotImpact } from '../components/Impact'
import { ChangeSummary } from '../components/ChangeSummary'
import { useEffect, useState, useMemo, useRef } from 'react'
import { ArrowLeft, ArrowUpRight, File, GitBranch } from 'lucide-react'
import { BranchSelect, Filter } from '../components/Common'
import {
  compare,
  pullRequest,
  recentPulls,
  shaPattern,
  sourceUrl,
  excludedPath,
  message,
  secret,
  type Branch,
  type Live,
  type Comparison,
  type Commit,
  type Change,
} from '../api/github'

type Diff = Comparison & { more: boolean }
const short = (id: string) => id.slice(0, 8)
function safePatch(f: Change) {
  return f.patch &&
    f.patch.length <= 65536 &&
    !excludedPath(f.filename) &&
    (!f.previous_filename || !excludedPath(f.previous_filename)) &&
    !secret.test(f.patch)
    ? f.patch
    : undefined
}

// A single comparison lives as long as its selected snapshot. Explicit refresh still refetches.
const recent = new WeakMap<Live, { key: string; diff: Diff }>()

function History({ result, repo }: { result: Diff; repo: string }) {
  const [message, select] = useState('')
  const commits = [
    ...new Map(
      [result.merge_base_commit, ...result.commits].filter(Boolean).map((c) => [c.sha, c]),
    ).values(),
  ]
  const visible = commits.slice(0, 10)
  const parents = (c: Commit) => c.parents ?? []
  return (
    <details className="history-panel" open>
      <summary>
        Commit relationships · {result.ahead_by} ahead · {result.behind_by} behind
      </summary>
      <div className="dotted commit-map" tabIndex={0} role="region" aria-label="Commits and parents">
        <svg
          width={Math.max(230, visible.length * 108)}
          height="112"
          role="group"
          aria-label="Each line joins a commit to a listed parent"
        >
          {visible.map((c, i) =>
            parents(c).map((parent) => {
              const previous = visible.findIndex((other) => other.sha === parent.sha)
              if (previous < 0) return null
              const a = 54 + previous * 108,
                b = 54 + i * 108
              return (
                <path
                  key={c.sha + parent.sha}
                  d={
                    'M' +
                    a +
                    ' 57 Q' +
                    (a + b) / 2 +
                    ' ' +
                    (i - previous === 1 ? 57 : -16) +
                    ' ' +
                    b +
                    ' 57'
                  }
                  fill="none"
                  stroke="var(--pine)"
                  strokeWidth="2.5"
                />
              )
            }),
          )}
          {visible.map((c, i) => (
            <CommitPoint
              key={c.sha}
              x={54 + i * 108}
              y={57}
              label={short(c.sha) + ' · ' + c.commit.message.split('\n')[0].slice(0, 200)}
              select={() =>
                select(short(c.sha) + ' · ' + c.commit.message.split('\n')[0].slice(0, 200))
              }
            >
              <circle
                r="8"
                fill={c.sha === result.merge_base_commit?.sha ? 'var(--ink)' : 'var(--pine)'}
              />
              <text textAnchor="middle" y="30" fontSize="15" fill="var(--ink)">
                {short(c.sha)}
              </text>
            </CommitPoint>
          ))}
        </svg>
      </div>
      <p>
        <span role="status">{message || 'Select a commit to read its message.'}</span>
        <br />
        From the common ancestor. Lines show confirmed parents within the first {visible.length}{' '}
        displayed commits. A gap means the parent is outside this view.
      </p>
      <details>
        <summary>Commit messages ({commits.length})</summary>
        {commits.map((c) => (
          <p key={c.sha}>
            <a
              className="reference"
              target="_blank"
              rel="noreferrer"
              href={'https://github.com/' + repo + '/commit/' + c.sha}
            >
              {short(c.sha)} <ArrowUpRight />
            </a>{' '}
            {c.commit.message.split('\n')[0].slice(0, 200)} · {c.commit.author?.date?.slice(0, 10)}
          </p>
        ))}
      </details>
    </details>
  )
}

type Pull = Awaited<ReturnType<typeof pullRequest>>

function Changes({
  live,
  result,
  base,
  head,
}: {
  live: Live
  result: Diff | Pull
  base: string
  head: string
}) {
  const pull = 'number' in result
  const files = result.files ?? []
  const partial = pull
    ? result.partial
    : result.more ||
      !result.files ||
      files.length >= 300 ||
      result.commits.length < result.total_commits
  const evidence = useMemo(() => files.map((f) => ({ ...f, patch: safePatch(f) })), [result])
  const missing = evidence.filter((f) => !f.patch).length
  const sum = (key: 'additions' | 'deletions') => files.reduce((n, f) => n + f[key], 0)
  return (
    <>
      {pull ? (
        <article className="pull">
          <h2>
            <a
              className="reference"
              target="_blank"
              rel="noreferrer"
              href={'https://github.com/' + live.preview.repo + '/pull/' + result.number}
            >
              #{result.number} {result.title} ↗
            </a>
          </h2>
          <p>
            {result.status} · {result.total} reported files · {short(base)} → {short(head)}
          </p>
          <details open>
            <summary>Description</summary>
            <p>{result.description || 'No description provided.'}</p>
          </details>
        </article>
      ) : (
        <p>
          GitHub comparison · {short(base)} … {short(head)}. Changes are measured from the common
          ancestor to the comparison tip.
        </p>
      )}
      {partial && (
        <p className="notice">
          Incomplete comparison. GitHub may omit files or commits. Totals cover the returned files only.
        </p>
      )}
      {!pull && <History repo={live.preview.repo} result={result} />}
      {base !== head && (
        <SnapshotImpact
          key={base + head}
          live={live}
          base={base}
          head={head}
          files={files}
          pull={pull}
        />
      )}
      {files.length > 0 && (
        <ChangeSummary
          comparison={base + '...' + head}
          related={live.result.revision === base || live.result.revision === head}
          data={live.data}
          files={evidence}
          partial={partial}
          revision={'snapshot ' + short(live.result.revision)}
        />
      )}
      {missing > 0 && (
        <p>{missing} patch(es) unavailable or excluded. GitHub may also shorten large patches.</p>
      )}
      {!result.files ? (
        <p>File details unavailable.</p>
      ) : (
        <>
          <div className="totals">
            <h2>
              {files.length} changed {files.length === 1 ? 'file' : 'files'}
            </h2>
            <b className="add">+{sum('additions')}</b>
            <b className="remove">−{sum('deletions')}</b>
          </div>
          {!files.length && <p>No changed files reported in this direction.</p>}
          {evidence.map((file) => (
            <details className="change" key={file.filename}>
              <summary>
                <File />
                <span>
                  <small className="status-label">{file.status}</small> <code>{file.filename}</code>
                </span>
                <b className="add">+{file.additions}</b>
                <b className="remove">−{file.deletions}</b>
              </summary>
              <p>
                {file.status}
                {file.previous_filename && ' from ' + file.previous_filename}
              </p>
              {!excludedPath(file.filename) &&
                (file.status !== 'removed' || pull || result.merge_base_commit) && (
                  <a
                    className="reference"
                    target="_blank"
                    rel="noreferrer"
                    href={sourceUrl(
                      {
                        repo: live.preview.repo,
                        commit: {
                          ...live.preview.commit,
                          sha:
                            file.status === 'removed'
                              ? pull
                                ? base
                                : result.merge_base_commit.sha
                              : head,
                        },
                      },
                      { path: file.filename, line: 0 },
                    )}
                  >
                    View {file.status === 'removed' ? 'previous ' : ' '}source on GitHub ↗
                  </a>
                )}
              {file.patch ? (
                <pre tabIndex={0}>
                  {file.patch.split('\n').map((line, i) => (
                    <span
                      key={i}
                      className={line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : ''}
                    >
                      {line + '\n'}
                    </span>
                  ))}
                </pre>
              ) : (
                <p>No displayable text patch.</p>
              )}
            </details>
          ))}
        </>
      )}
    </>
  )
}

function PullRequests({ live }: { live: Live }) {
  const [number, setNumber] = useState('')
  const [list, setList] = useState<Awaited<ReturnType<typeof recentPulls>>>()
  const [pull, setPull] = useState<Pull>()
  const [error, setError] = useState('')
  const [loading, busy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function load(id?: string) {
    setError('')
    if (id !== undefined && !/^[1-9][0-9]{0,9}$/.test(id)) {
      setError('Enter a positive pull request number.')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    busy(true)
    try {
      if (id === undefined) setList(await recentPulls(live.preview.repo, controller.signal))
      else {
        setPull(undefined)
        setNumber(id)
        setPull(await pullRequest(live.preview.repo, Number(id), controller.signal))
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <form
        className="lookup"
        onSubmit={(e) => {
          e.preventDefault()
          if (!loading) void load(number.trim())
        }}
      >
        <label>
          Pull request number
          <input
            required
            inputMode="numeric"
            placeholder="e.g. 42"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            disabled={loading}
            maxLength={10}
          />
        </label>
        <button className="primary" disabled={loading}>
          Open pull request
        </button>
        <button
          className="proof"
          type="button"
          disabled={loading}
          onClick={() => (list ? setList(undefined) : load())}
        >
          {list ? 'Hide recent' : 'Browse recent'}
        </button>
      </form>
      {loading && <p role="status">Reading pull requests…</p>}
      {error && <p role="alert">{error}</p>}
      {list && !list.length && <p role="status">No public pull requests found.</p>}
      {list?.map((row) => (
        <button
          key={row.number}
          className="proof"
          disabled={loading}
          onClick={() => {
            setList(undefined)
            void load(String(row.number))
          }}
        >
          #{row.number} {row.title}
        </button>
      ))}
      {pull && (
        <Changes key={pull.number} live={live} result={pull} base={pull.base} head={pull.head} />
      )}
    </>
  )
}

export function LiveBranches({
  live,
  branches,
  more,
}: {
  live: Live
  branches: Branch[]
  more: boolean
}) {
  const { preview: p } = live
  const names = branches.map((b) => b.name)
  const initialBase = p.defaultBranch || p.branch
  const [base, setBase] = useState(initialBase)
  const [head, setHead] = useState(
    p.branch !== initialBase ? p.branch : (names.find((n) => n !== initialBase) ?? p.branch),
  )
  const [query, search] = useState('')
  const [requested, setRequested] = useState(0)
  const [diff, setDiff] = useState<Diff>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const filtered = names.filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()))
  const sha = (name: string) => branches.find((b) => b.name === name)?.commit.sha ?? ''
  const [mode, setMode] = useState('Branches')
  const [left, setLeft] = useState(sha(base))
  const [right, setRight] = useState(sha(head))
  const commits = mode === 'Commits'
  const a = commits ? left.trim().toLowerCase() : sha(base),
    b = commits ? right.trim().toLowerCase() : sha(head)
  const valid = shaPattern.test(a) && shaPattern.test(b)
  function change(left: string, right: string) {
    setMode('Branches')
    setHead(right)
    setBase(left)
    setRequested(0)
    setDiff(undefined)
    setError('')
    setLoading(false)
  }
  useEffect(() => {
    if (mode === 'Pull requests' || !valid) return
    const key = a + '...' + b
    const cached = recent.get(live)
    if (!requested) {
      if (cached?.key === key) setDiff(cached.diff)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setError('')
    compare(p.repo, a, b, signal)
      .then((result) => {
        if (!signal.aborted) {
          recent.set(live, { key, diff: result })
          setDiff(result)
        }
      })
      .catch((e) => {
        if (!signal.aborted) setError(message(e))
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [requested, p.repo, a, b, live, mode, valid])
  return (
    <div className="columns branches">
      <aside className="sidebar">
        <h2>Branches</h2>
        <Filter label="Find a branch" value={query} set={search} />
        <div className="list">
          {filtered.map((name) => (
            <button
              key={name}
              aria-current={name === head || undefined}
              onClick={() => change(base, name)}
            >
              <GitBranch />
              {name}
              {name === p.defaultBranch && <span className="badge">Default</span>}
            </button>
          ))}
          {!filtered.length && <p role="status">No matching branches.</p>}
        </div>
        {more && <p>Partial branch list. Use Load more branches above.</p>}
      </aside>
      <section className="comparison">
        <h1>
          {mode === 'Branches' ? 'Compare branches' : commits ? 'Compare commits' : 'Pull requests'}
        </h1>
        <div className="segment modes">
          {['Branches', 'Commits', 'Pull requests'].map((name) => (
            <button
              key={name}
              aria-pressed={mode === name}
              onClick={() => {
                if (mode !== name) {
                  change(base, head)
                  setMode(name)
                }
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {mode === 'Pull requests' ? (
          <PullRequests live={live} />
        ) : (
          <>
            {commits ? (
              <div className="lookup">
                <label>
                  Base commit
                  <input
                    value={left}
                    onChange={(e) => {
                      setLeft(e.target.value)
                      setDiff(undefined)
                      setRequested(0)
                      setError('')
                      setLoading(false)
                    }}
                  />
                </label>
                <label>
                  Comparison commit
                  <input
                    value={right}
                    onChange={(e) => {
                      setRight(e.target.value)
                      setDiff(undefined)
                      setRequested(0)
                      setError('')
                      setLoading(false)
                    }}
                  />
                </label>
              </div>
            ) : (
              <div className="selectors">
                <BranchSelect
                  label="Base"
                  names={names.includes(base) ? names : [base, ...names]}
                  value={base}
                  set={(v) => change(v, head)}
                />
                <button disabled={!valid} aria-label="Swap branches" onClick={() => change(head, base)}>
                  <ArrowLeft />
                </button>
                <BranchSelect label="Compare" names={names} value={head} set={(v) => change(base, v)} />
              </div>
            )}
            {!valid ? (
              <p role="status">
                {commits
                  ? 'Paste both complete 40-character commit IDs from GitHub.'
                  : 'The default branch is outside the available list. Load more branches or choose another base.'}
              </p>
            ) : a === b ? (
              <p>
                {!commits && names.length === 1
                  ? 'Only one branch is currently available.'
                  : 'Both selections point to the same commit. No changes.'}
              </p>
            ) : (
              <button className="primary" disabled={loading} onClick={() => setRequested((r) => r + 1)}>
                {loading ? 'Comparing…' : diff ? 'Refresh comparison' : 'Compare revisions'}
              </button>
            )}
            {error && <p role="alert">{error}</p>}
            {diff && <Changes key={a + b} live={live} result={diff} base={a} head={b} />}
          </>
        )}
      </section>
    </div>
  )
}

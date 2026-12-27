import { ChangeSummary } from '../components/ChangeSummary'
import { useEffect, useState, useMemo } from 'react'
import { ArrowLeft, ArrowUpRight, File, GitBranch } from 'lucide-react'
import { BranchSelect, Filter } from '../components/Common'
import {
  compare,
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
    !excludedPath(f.filename) &&
    (!f.previous_filename || !excludedPath(f.previous_filename)) &&
    !secret.test(f.patch)
    ? f.patch
    : undefined
}

// A single comparison lives as long as its selected snapshot. Explicit refresh still refetches.
const recent = new WeakMap<Live, { key: string; diff: Diff }>()

function History({ result, repo }: { result: Diff; repo: string }) {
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
          role="img"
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
            <g key={c.sha} transform={'translate(' + (54 + i * 108) + ' 57)'}>
              <circle
                r="8"
                fill={c.sha === result.merge_base_commit?.sha ? 'var(--ink)' : 'var(--pine)'}
              />
              <text textAnchor="middle" y="30" fontSize="15" fill="var(--ink)">
                {short(c.sha)}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <p>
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

function Changes({
  live,
  result,
  base,
  head,
}: {
  live: Live
  result: Diff
  base: string
  head: string
}) {
  const files = result.files ?? []
  const partial =
    result.more || !result.files || files.length >= 300 || result.commits.length < result.total_commits
  const evidence = useMemo(() => files.map((f) => ({ ...f, patch: safePatch(f) })), [result])
  const missing = files.filter((f) => !safePatch(f)).length
  const sum = (key: 'additions' | 'deletions') => files.reduce((n, f) => n + f[key], 0)
  return (
    <>
      <p>
        GitHub comparison · {short(base)} … {short(head)}. Changes are measured from the common ancestor
        to the comparison tip.
      </p>
      {partial && (
        <p className="notice">
          Incomplete comparison. GitHub may omit files or commits. Totals cover the returned files only.
        </p>
      )}
      <History repo={live.preview.repo} result={result} />
      {files.length > 0 && (
        <ChangeSummary
          comparison={base + '...' + head}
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
          {files.map((file) => (
            <details className="change" key={file.filename}>
              <summary>
                <File />
                <code>{file.filename}</code>
                <b className="add">+{file.additions}</b>
                <b className="remove">−{file.deletions}</b>
              </summary>
              <p>
                {file.status}
                {file.previous_filename && ' from ' + file.previous_filename}
              </p>
              {safePatch(file) ? (
                <pre tabIndex={0}>
                  {safePatch(file)!
                    .split('\n')
                    .map((line, i) => (
                      <span
                        key={i}
                        className={
                          line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : ''
                        }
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
  const [base, setBase] = useState(p.branch)
  const [head, setHead] = useState(names.find((n) => n !== p.branch) ?? p.branch)
  const [query, search] = useState('')
  const [requested, setRequested] = useState(0)
  const [diff, setDiff] = useState<Diff>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const filtered = names.filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()))
  const sha = (name: string) => branches.find((b) => b.name === name)!.commit.sha
  const a = sha(base),
    b = sha(head)
  function change(left: string, right: string) {
    setHead(right)
    setBase(left)
    setRequested(0)
    setDiff(undefined)
    setError('')
    setLoading(false)
  }
  useEffect(() => {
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
  }, [requested, p.repo, a, b, live])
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
        <h1>Compare branches</h1>
        <div className="selectors">
          <BranchSelect label="Base" names={names} value={base} set={(v) => change(v, head)} />
          <button aria-label="Swap branches" onClick={() => change(head, base)}>
            <ArrowLeft />
          </button>
          <BranchSelect label="Compare" names={names} value={head} set={(v) => change(base, v)} />
        </div>
        {a === b ? (
          <p>
            {names.length === 1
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
      </section>
    </div>
  )
}

import '../styles/insights.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  analyze,
  fileLimit,
  sourceLimit,
  message,
  revisionPreview,
  sourceUrl,
  type Live,
  type Preview,
  type Change,
} from '../api/github'
import { graphDelta, treeDelta, type EvidenceGraph } from '../types/insights'
import { routeTo, type Location, type Item } from '../types/snapshot'

type Pair = {
  left: EvidenceGraph
  right: EvidenceGraph
  changed: Set<string>
  before?: Preview
  after?: Preview
}

const label = (node: Item) => (['SERVICE', 'CLASS'].includes(node.kind) ? node.name : node.path)

function Evidence({ info, refAt }: { info?: Preview; refAt: Location }) {
  const text = refAt.path + ' · Line ' + refAt.line
  return info ? (
    <a className="reference" href={sourceUrl(info, refAt)} target="_blank" rel="noreferrer">
      {text} ↗
    </a>
  ) : (
    <span>{text}</span>
  )
}

export function Impact({ left, right, changed, before, after }: Pair) {
  const delta = useMemo(() => graphDelta(left, right, changed), [left, right, changed])
  const { added, removed, edges, affected } = delta
  const direct = affected.filter((a) => a.distance === 1).length
  const count = (change: string) => edges.filter((e) => e.change === change).length
  const [limit, show] = useState(20)
  const [filter, setFilter] = useState('')
  const visible = edges.filter((e) => !filter || e.change === filter)
  return (
    <section className="impact">
      {affected.length ? (
        <p>
          {direct} direct and {affected.length - direct} indirect dependents outside the changed files
          may need review. These paths show possible effects, not confirmed failures.
        </p>
      ) : (
        <p>No dependents outside the changed files were resolved in these selections.</p>
      )}
      {affected.length > 0 && (
        <details>
          <summary>Trace affected components ({affected.length})</summary>
          {affected.map((a) => {
            const data = a.after ? right : left
            const path = routeTo(data.routes[a.source.id].usedBy, a.item.id).reverse()
            return (
              <details key={a.item.id}>
                <summary>
                  {label(a.item)} ·{' '}
                  {a.distance === 1 ? 'Direct' : 'Indirect · ' + a.distance + ' steps'} ·{' '}
                  {a.after ? 'after' : 'before'}
                </summary>
                <Witness data={data} path={path} info={a.after ? after : before} />
              </details>
            )
          })}
        </details>
      )}
      <h3>Architecture & dependencies</h3>
      <p>
        {count('Added')} links added · {count('Removed')} removed · {count('Retained')} retained around
        changed files. Only resolved links in these selections are compared. Missing files or unresolved
        references can hide a link.
      </p>
      {(
        [
          [added, 'Added'],
          [removed, 'Removed'],
        ] as const
      ).map(([items, action]) =>
        items.map((n) => (
          <p key={n.id}>
            {action} service · {n.name} ·{' '}
            <Evidence info={action === 'Added' ? after : before} refAt={n} />
          </p>
        )),
      )}
      {edges.length > 0 && (
        <>
          <label className="measure">
            Show links{' '}
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                show(20)
              }}
            >
              <option value="">All</option>
              {['Added', 'Removed', 'Retained'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <div className="link-map dotted">
            {visible.slice(0, limit).map(({ from, to, link, change, after: isAfter }, i) => (
              <div key={i}>
                <strong className={change === 'Removed' ? 'remove' : 'add'}>{change}</strong>
                <div className="route">
                  <span>{label(from)}</span> → <span>{label(to)}</span>
                </div>
                <small>
                  {link.relation === 'build context'
                    ? 'Source folder used to build this service'
                    : link.basis === 'DECLARED'
                      ? 'Declared service dependency'
                      : /import|from|require/i.test(link.relation)
                        ? 'Linked by an import'
                        : 'Linked by a code reference'}{' '}
                  in the {isAfter ? 'comparison' : 'base'} version{' '}
                  {(isAfter ? after : before)?.commit.sha.slice(0, 8)} ·{' '}
                  <Evidence info={isAfter ? after : before} refAt={link} />
                </small>
              </div>
            ))}
            {!visible.length && <p>No matching links.</p>}
            {limit < visible.length && (
              <button className="proof" onClick={() => show(limit + 20)}>
                Show more links
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Witness({ path, data, info }: { path: string[]; data: EvidenceGraph; info?: Preview }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Supporting evidence</summary>
      {open &&
        path.slice(1).map((id, i) => {
          const edge = data.graph.links.find(
            (l) => l.from === path[i] && l.to === id && l.basis !== 'STRUCTURAL',
          )!
          const name = (key: string) => label(data.graph.nodes.find((n) => n.id === key)!)
          return (
            <p key={id}>
              {name(path[i])} → {name(id)} ·{' '}
              {edge.basis === 'DECLARED' ? 'Service declaration' : 'Code reference'} ·{' '}
              <Evidence info={info} refAt={edge} />
            </p>
          )
        })}
    </details>
  )
}

// Keep a common selection on both sides whenever a path exists in both trees.
function planPair(before: Preview, after: Preview, live: Live, files: Change[], pull: boolean) {
  const delta = treeDelta(before.eligible, after.eligible)
  const changed = new Set(
    files.flatMap((f) => (f.previous_filename ? [f.filename, f.previous_filename] : [f.filename])),
  )
  if (!pull) {
    changed.clear()
    for (const path of delta.files.keys()) changed.add(path)
  }
  const sizes = (p: Preview) => new Map(p.eligible.map((e) => [e.path, e.size]))
  const a = sizes(before),
    b = sizes(after)
  const paths = new Set<string>()
  let bytesA = 0,
    bytesB = 0
  const ordered = new Set([...changed, ...Object.keys(live.data.files)])
  for (const path of ordered) {
    if (paths.size === fileLimit) break
    if (!a.has(path) && !b.has(path)) continue
    const left = bytesA + (a.get(path) ?? 0),
      right = bytesB + (b.get(path) ?? 0)
    if (left > sourceLimit || right > sourceLimit) continue
    paths.add(path)
    bytesA = left
    bytesB = right
  }
  return {
    before,
    after,
    delta,
    paths,
    changed,
    omitted: [...changed].filter((path) => !paths.has(path)).length,
    left: [...paths].filter((path) => a.has(path)),
    right: [...paths].filter((path) => b.has(path)),
  }
}

type Plan = ReturnType<typeof planPair>
const lastPair = new WeakMap<Live, { key: string; plan: Plan; pair: Pair; coverage: string }>()

function TreeChanges({ title, entries }: { title: string; entries: Map<string, string> }) {
  const [limit, set] = useState(30)
  const [open, toggle] = useState(false)
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        {title} ({entries.size})
      </summary>
      {open &&
        Array.from(entries)
          .slice(0, limit)
          .map(([name, status]) => (
            <p key={name}>
              {status} · {name}
            </p>
          ))}
      {limit < entries.size && (
        <button className="proof" onClick={() => set(limit + 30)}>
          Show more
        </button>
      )}
    </details>
  )
}

export function SnapshotImpact({
  live,
  base,
  head,
  files,
  pull = false,
}: {
  live: Live
  base: string
  head: string
  files: Change[]
  pull?: boolean
}) {
  const key = JSON.stringify([
    base,
    head,
    pull,
    pull ? files.map((f) => [f.filename, f.previous_filename]) : null,
  ])
  const recent = lastPair.get(live)
  const cached = recent?.key === key ? recent : undefined
  const sameTips = recent?.plan.before.commit.sha === base && recent.plan.after.commit.sha === head
  const [plan, setPlan] = useState(cached?.plan)
  const [result, setResult] = useState(cached)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function run() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setError('')
    setBusy('Reading pinned file trees…')
    try {
      if (!plan) {
        const before = sameTips ? recent.plan.before : await revisionPreview(live.preview, base, signal)
        const after = sameTips ? recent.plan.after : await revisionPreview(live.preview, head, signal)
        signal.throwIfAborted()
        setPlan(planPair(before, after, live, files, pull))
        return
      }
      const { before, after, paths, changed } = plan
      // A PR and a branch comparison can share graphs but start impact from different paths.
      if (
        sameTips &&
        paths.size === recent.plan.paths.size &&
        [...paths].every((path) => recent.plan.paths.has(path))
      ) {
        const reused = { key, plan, pair: { ...recent.pair, changed }, coverage: recent.coverage }
        lastPair.set(live, reused)
        setResult(reused)
        return
      }
      const read = (p: Preview, previous: Live, part: string) =>
        analyze(
          p,
          paths,
          signal,
          (s) => {
            if (!signal.aborted) setBusy(part + ' · ' + s)
          },
          previous,
        )
      // Run sequentially. Prefer the active revision so the other side can reuse matching blobs.
      const reverse = live.result.revision === head
      const first = await read(reverse ? after : before, live, '1 of 2')
      signal.throwIfAborted()
      if (first.skipped.some((s) => s.reason.includes('rate limit')))
        throw new Error('GitHub rate limit reached. Please retry later.')
      const second = await read(reverse ? before : after, first, '2 of 2')
      signal.throwIfAborted()
      const [a, b] = reverse ? [second, first] : [first, second]
      const describe = (s: Live) =>
        Object.keys(s.data.files).length +
        ' of ' +
        s.preview.eligible.length +
        ' eligible files · ' +
        s.skipped.length +
        ' unread · ' +
        s.data.graph.issues.length +
        ' issues · ' +
        Object.values(s.data.graph.coverage).filter((v) => v === 'STRUCTURE_ONLY').length +
        ' mapped without detailed dependencies'
      const coverage = 'Before · ' + describe(a) + '. After · ' + describe(b) + '.'
      const snapshot = ({ graph, routes }: EvidenceGraph) => ({ graph, routes })
      const record = {
        key,
        plan,
        pair: { left: snapshot(a.data), right: snapshot(b.data), changed, before, after },
        coverage,
      }
      if (!a.skipped.length && !b.skipped.length) lastPair.set(live, record)
      setResult(record)
    } catch (e) {
      if (!signal.aborted) setError(message(e))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy('')
      }
    }
  }
  return (
    <section className="snapshot-box">
      <h3>What could be affected?</h3>
      <p>
        Compare the two tips directly ({base.slice(0, 8)} → {head.slice(0, 8)}).{' '}
        {pull
          ? 'Impact starts from the listed pull request paths. The tips can also differ because of unrelated base changes.'
          : 'This can include changes on either side since the branches split.'}
      </p>
      {plan && (
        <>
          <TreeChanges title="Changed folders" entries={plan.delta.folders} />
          <TreeChanges title="Changed files between tips" entries={plan.delta.files} />
          <p>Eligible trees only. Moves appear as a removal and an addition.</p>
          {plan.omitted > 0 && (
            <p className="notice">
              Partial · {plan.omitted} changed paths are excluded or outside the selection limits.
            </p>
          )}
          <details>
            <summary>
              Review selected paths · {plan.left.length} before, {plan.right.length} after
            </summary>
            {[...plan.paths].map((path) => (
              <p key={path}>
                {path} · {plan.delta.files.get(path) ?? 'Unchanged'}
              </p>
            ))}
          </details>
          {!result && (
            <p>
              Changed paths come first, then your workspace selection, up to 128 paths and 2 MiB per
              tip. Confirm to read these files and send selected source files to the BranchLens server.
              Matching results are reused.
            </p>
          )}
        </>
      )}
      {!result &&
        !busy &&
        (plan && (!plan.left.length || !plan.right.length) ? (
          <p>Both snapshots need at least one eligible selected file.</p>
        ) : (
          <button className="primary" onClick={run}>
            {plan ? 'Analyze both snapshots' : 'Preview changes'}
          </button>
        ))}
      {busy && (
        <p role="status">
          <progress aria-label="Working" />
          {busy} The server may need a minute to wake up.{' '}
          <button
            className="proof"
            onClick={() => {
              pending.current?.abort()
              pending.current = null
              setBusy('')
            }}
          >
            Cancel
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <p>{result.coverage}</p>
          <Impact {...result.pair} />
        </>
      )}
    </section>
  )
}

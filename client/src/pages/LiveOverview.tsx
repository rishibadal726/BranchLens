import { folderMap } from '../types/folders'
import { ItemAnalysis } from '../components/Analysis'
import { useMemo, useState } from 'react'
import { ArrowUpRight, ClipboardList } from 'lucide-react'
import type { Live } from '../api/github'
import { sourceUrl } from '../api/github'
import type { Item, Location } from '../types/snapshot'
import { Graph } from '../components/Graph'
import { Modal } from '../components/Common'
import { ProjectSummary } from '../components/ProjectSummary'
import { SnapshotTree } from '../components/SnapshotTree'

type Props = { live: Live; show: (r: Location) => void }
function Coverage({ live, close, show }: Props & { close: () => void }) {
  const { preview, skipped, data } = live
  const { technologies, issues, coverage } = data.graph
  return (
    <Modal title="Analysis coverage" close={close}>
      <p>
        {Object.keys(coverage).length} submitted ·{' '}
        {preview.eligible.length - Object.keys(coverage).length - skipped.length} unselected ·{' '}
        {skipped.length} not read
      </p>
      {Object.entries(preview.exclusions).map(([name, n]) => (
        <p key={name}>
          {name} · {n}
        </p>
      ))}
      {skipped.map((s) => (
        <p key={s.path}>
          {s.path} · {s.reason}
        </p>
      ))}
      <p>
        {Object.values(coverage).filter((v) => v === 'ANALYZED').length} analyzed ·{' '}
        {Object.values(coverage).filter((v) => v === 'MANIFEST').length} manifests ·{' '}
        {Object.values(coverage).filter((v) => v === 'STRUCTURE_ONLY').length} mapped without detailed
        dependencies · {Object.values(coverage).filter((v) => v === 'SKIPPED').length} skipped by parser
      </p>
      <h3>File coverage</h3>
      {Object.entries(coverage).map(([path, state]) => (
        <p key={path}>
          {path} ·{' '}
          {state === 'STRUCTURE_ONLY'
            ? 'Structure mapped. Detailed dependencies unavailable.'
            : state.toLowerCase().replaceAll('_', ' ')}
        </p>
      ))}
      <h3>Technology evidence</h3>
      {!technologies.length && <p>No recognized technology markers in this selection.</p>}
      {technologies.map((t, i) => (
        <button
          className="proof"
          key={i}
          onClick={() => {
            close()
            show(t)
          }}
        >
          {t.name} · {t.path}
          {t.line > 0 ? ':' + t.line : ''}
        </button>
      ))}
      <h3>Reference issues ({issues.length})</h3>
      {issues.map((i, k) => (
        <p key={k}>
          {i.problem.toLowerCase()} · {i.detail} at {i.path}
          {i.line > 0 ? ':' + i.line : ''}
        </p>
      ))}
      <p>
        External packages, missing files and unsupported syntax can leave gaps. A missing arrow does not
        rule out a relationship.
      </p>
    </Modal>
  )
}

function Details({ live, show, item, pick }: Props & { item: Item; pick: (n: Item) => void }) {
  const { data, result, preview } = live
  const { nodes, links, coverage } = data.graph
  const directory = item.kind === 'FOLDER' || item.kind === 'REPOSITORY'
  const file = item.kind === 'FILE'
  const included = (path: string) => (directory ? path.startsWith(item.path) : path === item.path)
  const files = Object.keys(data.files).filter(included)
  const symbols = nodes.filter(
    (n) =>
      ['MODULE', 'CLASS', 'SERVICE'].includes(n.kind) &&
      (directory || file ? included(n.path) : n.id === item.id),
  )
  const ids = new Set(symbols.map((s) => s.id))
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const impact = new Set(
    symbols.flatMap((n) => Object.keys(data.routes[n.id]?.usedBy ?? {})).filter((id) => !ids.has(id)),
  )
  const summary = Object.hasOwn(result.summary.files, item.path)
    ? result.summary.files[item.path]
    : undefined
  const context = links.find((l) => l.from === item.id && l.relation === 'build context')
  function list(outgoing: boolean) {
    const relevant = links.filter(
      (e) =>
        e.basis !== 'STRUCTURAL' &&
        (outgoing ? ids.has(e.from) && !ids.has(e.to) : ids.has(e.to) && !ids.has(e.from)),
    )
    if (!relevant.length)
      return (
        <p>
          None resolved in the selection.{' '}
          {!outgoing &&
          (result.partial ||
            live.skipped.length ||
            preview.eligible.length > Object.keys(coverage).length ||
            coverage[item.path] === 'STRUCTURE_ONLY')
            ? 'Coverage is incomplete. See Analysis coverage for details.'
            : ''}
        </p>
      )
    return relevant.map((link, i) => {
      const target = byId.get(outgoing ? link.to : link.from)!
      return (
        <div key={i}>
          <button className="proof" onClick={() => pick(target)}>
            {target.name}
          </button>
          <button className="evidence" onClick={() => show(link)}>
            {link.basis === 'DECLARED' ? 'Declared' : 'Inferred'} · {link.path} · Line {link.line}
          </button>
        </div>
      )
    })
  }
  return (
    <aside className="details" aria-label="Selected component" aria-live="polite">
      <h2>{item.name}</h2>
      <p>
        {item.language} {item.kind.toLowerCase()}
      </p>
      {(directory || summary) && <ItemAnalysis data={data} item={item} show={show} />}
      {directory ? (
        <section>
          <h3>Contents</h3>
          <p>
            {item.path || 'Repository root'} · {files.length} of{' '}
            {preview.eligible.filter((e) => included(e.path)).length} eligible files selected.
          </p>
          {files.map((path) => (
            <button key={path} className="proof" onClick={() => pick(byId.get('file:' + path)!)}>
              {path}
            </button>
          ))}
        </section>
      ) : (
        <>
          {!summary ? (
            <section>
              <h3>Analysis</h3>
              <p>Not analyzed. Use Edit selection to include this file.</p>
              <h3>View source code</h3>
              <a className="reference" href={sourceUrl(preview, item)} target="_blank" rel="noreferrer">
                {item.path} <ArrowUpRight />
              </a>
            </section>
          ) : (
            <>
              {coverage[item.path] === 'SKIPPED' && <p>File analysis is incomplete.</p>}
              {context && (
                <button className="proof" onClick={() => pick(byId.get(context.to)!)}>
                  Build context · {context.to}
                </button>
              )}
            </>
          )}
        </>
      )}
      {files.length > 0 && (
        <>
          <div className="group">
            <section>
              <h3>Depends on</h3>
              {list(true)}
            </section>
            <section>
              <h3>Used by</h3>
              {list(false)}
            </section>
          </div>
          {impact.size > 0 && (
            <section>
              <h3>Potential impact</h3>
              <p>
                {impact.size} other {impact.size === 1 ? 'component' : 'components'} may need review.
              </p>
              {[...impact].map((id) => (
                <button key={id} className="proof" onClick={() => pick(byId.get(id)!)}>
                  {byId.get(id)!.name}
                </button>
              ))}
            </section>
          )}
        </>
      )}
    </aside>
  )
}

export function LiveOverview({ live, show }: Props) {
  const { preview: p, result, data } = live
  const { nodes, links, technologies } = data.graph
  const [report, setReport] = useState(false)
  const [page, setPage] = useState(0)
  const components = nodes.filter(
    (n) => n.kind === 'SERVICE' || n.kind === 'CLASS' || n.kind === 'MODULE',
  )
  const dependencies = links.filter((e) => e.basis !== 'STRUCTURAL')
  const connected = new Set(dependencies.flatMap((l) => [l.from, l.to]))
  const services = components.filter((c) => c.kind === 'SERVICE')
  const groupable =
    !services.length && nodes.some((n) => n.kind === 'FOLDER') && Object.keys(data.files).length > 6
  const [grouped, setGrouped] = useState(groupable)
  const [tree, setTree] = useState(!services.length && !dependencies.length)
  const [current, pick] = useState(
    services[0] ??
      (groupable ? nodes.find((n) => n.id === 'root') : components.find((n) => connected.has(n.id))) ??
      nodes[0],
  )
  const [parent, setParent] = useState('root')
  const ordered = (services.length ? services : components.filter((n) => connected.has(n.id))).sort(
    (a, b) => Object.keys(data.routes[b.id].uses).length - Object.keys(data.routes[a.id].uses).length,
  )
  const parentNode = nodes.find((n) => n.id === parent)!
  const groups = useMemo(() => folderMap(data.graph, parentNode), [data, parentNode])
  const structural = links.filter((e) => e.relation === 'contains' && e.from === parent)
  const all = tree || grouped ? groups.items : ordered
  const slice = all.slice(page * 6, page * 6 + 6)
  const displayed = tree ? [parentNode, ...slice] : slice
  const ids = new Set(displayed.map((n) => n.id))
  const edges = (tree ? structural : grouped ? groups.edges : dependencies).filter(
    (e) => ids.has(e.from) && ids.has(e.to),
  )
  const up = links.find((e) => e.relation === 'contains' && e.to === parent)?.from
  function navigate(id: string) {
    setParent(id)
    setPage(0)
    pick(nodes.find((n) => n.id === id)!)
  }
  const stats = Object.entries(p.languages).sort((a, b) => b[1] - a[1])
  const bytes = stats.reduce((sum, [, size]) => sum + size, 0)

  function select(n: Item) {
    pick(n)
    if ((tree || grouped) && n.kind === 'FOLDER' && nodes.some((m) => m.id === n.id)) {
      setPage(0)
      setParent(n.id)
    }
  }
  return (
    <div className="columns">
      <aside className="sidebar">
        <SnapshotTree live={live} pick={select} selected={current.id} />
        <section className="summary">
          <h3>Repository</h3>
          <p>{p.description || 'No GitHub description available.'}</p>
          <p>
            {[...new Set(technologies.map((t) => t.name))].join(' · ') ||
              'No recognized technology markers'}
          </p>
          <details>
            <summary>Languages & revision</summary>
            <p>
              GitHub’s current repository statistics by byte. These can differ from this pinned
              selection.
            </p>
            {stats.map(([lang, size]) => (
              <p key={lang}>
                {lang} · {((100 * size) / bytes).toFixed(1)}%
              </p>
            ))}
            {!stats.length && <p>GitHub supplied no language breakdown.</p>}
            <p>Default · {p.defaultBranch}</p>
            <p>
              {p.commit.commit.message.split('\n')[0].slice(0, 200)} ·{' '}
              {p.commit.commit.author?.date?.slice(0, 10)}
            </p>
          </details>
          <button className="reference" onClick={() => setReport(true)}>
            Analysis coverage <ClipboardList />
          </button>
        </section>
      </aside>
      <section className="graph-panel dotted">
        <div className="graph-title">
          <h1>Architecture</h1>
          <p>
            {tree
              ? 'Selected file structure · Lines connect a folder to its contents, not dependencies.'
              : services.length
                ? 'Declared Compose services · Arrows point to required services.'
                : grouped
                  ? 'Arrows show code references between these folders and files. Open a folder to see inside.'
                  : 'Arrows point to dependencies inferred from type references and imports.'}
          </p>
          {grouped && !tree && !edges.length && (
            <p>
              No references between these visible items. Check inside the folders for more connections.
            </p>
          )}
          <ProjectSummary data={data} show={show} description={p.description} />
          <div className="view-switch">
            {ordered.length > 0 && (
              <button
                onClick={() => {
                  setTree(!tree)
                  setPage(0)
                  setParent('root')
                  pick(tree && !grouped ? ordered[0] : nodes.find((n) => n.id === 'root')!)
                }}
              >
                {tree ? 'Show connections' : 'Show structure'}
              </button>
            )}
            {!tree && groupable && (
              <button
                onClick={() => {
                  setGrouped(!grouped)
                  navigate('root')
                  if (grouped) pick(ordered[0])
                }}
              >
                {grouped ? 'Show individual components' : 'Group by folder'}
              </button>
            )}
            {(tree || grouped) && parent !== 'root' && (
              <>
                <span>{parentNode.path}</span>
                {up && up !== 'root' && <button onClick={() => navigate(up)}>Up one folder</button>}
              </>
            )}
            {(tree || grouped) && parent !== 'root' && (
              <button
                onClick={() => {
                  setParent('root')
                  setPage(0)
                  pick(nodes[0])
                }}
              >
                Root folder
              </button>
            )}
            {all.length > 6 && (
              <>
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  {page + 1} / {Math.ceil(all.length / 6)}
                </span>
                <button disabled={(page + 1) * 6 >= all.length} onClick={() => setPage(page + 1)}>
                  Next
                </button>
                <small>Only links between visible nodes are drawn.</small>
              </>
            )}
          </div>
        </div>
        <Graph
          structure={tree}
          architecture={!tree && !!services.length && displayed.length <= 3}
          cards={displayed.map((item, i) => ({
            item,
            depth: tree ? (i === 0 ? 0 : 1) : slice.length > 3 ? Math.floor(i / 2) : i,
            note:
              item.kind === 'FOLDER'
                ? 'Folder · ' +
                  Object.keys(data.files).filter((path) => path.startsWith(item.path)).length +
                  ' selected'
                : item.language || item.kind.toLowerCase(),
            cycle: data.cycles.find((group) => group.includes(item.id))?.[0],
          }))}
          links={edges}
          selected={current.id}
          pick={(id) => select(nodes.find((n) => n.id === id)!)}
        />
      </section>
      <Details live={live} show={show} item={current} pick={select} />
      {report && <Coverage live={live} close={() => setReport(false)} show={show} />}
    </div>
  )
}

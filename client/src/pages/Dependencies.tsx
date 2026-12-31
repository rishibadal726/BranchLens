import { ItemAnalysis } from '../components/Analysis'
import { Heatmap } from '../components/Heatmap'
import { useMemo, useState } from 'react'
import { FileCode, Repeat2 } from 'lucide-react'
import { Graph } from '../components/Graph'
import { Filter } from '../components/Common'
import { routeTo, type Direction } from '../types/snapshot'
import type { ViewProps } from './Workspace'

export function Dependencies({
  data,
  show,
  live = false,
  partial = false,
}: ViewProps & { live?: boolean; partial?: boolean }) {
  const [heat, setHeat] = useState(false)
  const { modules, byId, cycles } = useMemo(() => {
    const components = data.graph.nodes.filter((n) => ['MODULE', 'CLASS', 'SERVICE'].includes(n.kind))
    const paths = new Set(components.map((n) => n.path))
    const modules = live
      ? [
          ...components.sort(
            (a, b) =>
              Object.keys(data.routes[b.id].uses).length - Object.keys(data.routes[a.id].uses).length,
          ),
          ...data.graph.nodes.filter((n) => n.kind === 'FILE' && !paths.has(n.path)),
        ]
      : components.filter((n) => n.kind === 'MODULE')
    const cycles = new Map(data.cycles.flatMap((group) => group.map((id) => [id, group] as const)))
    return { modules, byId: new Map(modules.map((n) => [n.id, n])), cycles }
  }, [data, live])
  const lookup = (id: string) => byId.get(id)!
  const [root, setRoot] = useState(modules[0].id)
  const [selected, setSelected] = useState(root)
  const [direction, setDirection] = useState<Direction>('uses')
  const [query, setQuery] = useState('')
  const [direct, setDirect] = useState(false)
  const reverse = direction === 'usedBy'
  const visits = data.routes[root][direction]
  const depth = (id: string) => visits[id]?.distance ?? 0
  const cycle = (id: string) => cycles.get(id)
  const reachable = Object.keys(visits).filter((id) => !direct || depth(id) <= 1)
  const shown = new Set<string>(routeTo(visits, selected))
  for (const id of reachable) {
    if (shown.size >= 18) break
    shown.add(id)
  }
  const cards = [...shown].map((id) => ({
    item: lookup(id),
    depth: depth(id),
    cycle: cycle(id)?.[0],
    note:
      id === root
        ? lookup(id).language || lookup(id).kind.toLowerCase()
        : depth(id) === 1
          ? 'Direct'
          : 'Indirect · ' + depth(id) + ' steps',
  }))
  const visible = new Set(cards.map((c) => c.item.id))
  const links = data.graph.links.filter(
    (e) => e.basis !== 'STRUCTURAL' && visible.has(e.from) && visible.has(e.to),
  )
  const item = lookup(selected)
  const group = new Set(cycle(selected))
  const dependents = Object.values(data.routes[selected].usedBy)
  const limited =
    partial ||
    data.graph.issues.length > 0 ||
    Object.values(data.graph.coverage).some((c) => c === 'SKIPPED' || c === 'STRUCTURE_ONLY')
  const path = routeTo(visits, selected)
  const filtered = modules.filter((m) =>
    (m.name + ' ' + m.path).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const focus = (id: string) => {
    setRoot(id)
    setSelected(id)
  }
  const count = (distance: number) =>
    Object.values(visits).filter((v) => (distance === 1 ? v.distance === 1 : v.distance > 1)).length
  return (
    <div className="columns dependencies">
      <aside className="sidebar">
        <h2>{live ? 'Components' : 'Modules'}</h2>
        <Filter label={live ? 'Find a file or type' : 'Search modules'} value={query} set={setQuery} />
        <small className="module-key">
          {filtered.length} results{' '}
          {cycles.size > 0 && (
            <>
              <Repeat2 aria-hidden="true" /> Circular dependency
            </>
          )}
        </small>
        <div className="list" role="region" aria-label="Scrollable module list" tabIndex={0}>
          {filtered.map((m) => (
            <button key={m.id} onClick={() => focus(m.id)} aria-current={m.id === root || undefined}>
              <FileCode />
              <span>
                {m.name}
                <small>{live ? m.path : m.path.slice(0, -m.name.length)}</small>
              </span>
              {cycle(m.id) && <Repeat2 aria-label="In cycle" />}
            </button>
          ))}
          {!filtered.length && <p role="status">No matching modules.</p>}
        </div>
        {filtered.length > 4 && (
          <small className="scroll-hint">Scroll the list or search for a file.</small>
        )}
      </aside>
      <section className="graph-panel dotted">
        <div className="graph-title">
          <h1>{lookup(root).name}</h1>
          <div className="options">
            <div className="segment">
              {(['uses', 'usedBy'] as const).map((d) => (
                <button
                  key={d}
                  aria-pressed={d === direction}
                  onClick={() => {
                    if (d !== direction) {
                      setDirection(d)
                      focus(selected)
                    }
                  }}
                >
                  {d === 'uses' ? 'Uses' : 'Used by'}
                </button>
              ))}
            </div>
            <label>
              <input
                type="checkbox"
                checked={direct}
                onChange={(e) => {
                  setDirect(e.target.checked)
                  setSelected(root)
                }}
              />{' '}
              Direct only
            </label>
            <button className="heat-button" onClick={() => setHeat(true)}>
              File connections and size
            </button>
          </div>
          <p>
            Arrows point to{' '}
            {lookup(root).kind === 'SERVICE'
              ? 'services required by the configuration'
              : 'dependencies found in code'}
            . {cards.some((c) => c.cycle) && 'Dashed arrows mark cycles.'}
          </p>
          <p role="status">
            {cards.length === 1
              ? 'No ' +
                (reverse
                  ? 'local dependents'
                  : live
                    ? 'resolved local dependencies'
                    : 'resolved local imports') +
                '.'
              : count(1) + ' direct · ' + count(2) + ' indirect' + (direct ? ' (hidden)' : '')}
            {cards.some((c) => c.cycle) && ' · Cycle detected'}
          </p>
          {reachable.length + 1 > cards.length && (
            <details className="explanation">
              <summary>Showing a subset · find a path</summary>
              {reachable.map((id) => (
                <button className="proof" key={id} onClick={() => setSelected(id)}>
                  {lookup(id).name} · {depth(id)} steps
                </button>
              ))}
            </details>
          )}
        </div>
        <Graph cards={cards} links={links} reverse={reverse} pick={setSelected} selected={selected} />
      </section>
      <aside className="details" aria-label="Dependency details" aria-live="polite">
        <h2>{item.name}</h2>
        <p>
          {item.language} {item.kind.toLowerCase()}
        </p>
        <ItemAnalysis data={data} item={item} show={show} />
        {live && item.kind === 'FILE' && data.graph.coverage[item.path] !== 'STRUCTURE_ONLY' && (
          <p>No dependency nodes resolved for this file. See Overview for coverage.</p>
        )}
        {selected !== root && (
          <section>
            <h3>Shortest path</h3>
            <p>
              {depth(selected) === 1 ? 'Direct' : 'Indirect'} · {depth(selected)}{' '}
              {depth(selected) === 1 ? 'step' : 'steps'}
            </p>
            {path.slice(1).map((id, i) => {
              const [from, to] = reverse ? [id, path[i]] : [path[i], id]
              const evidence = links.find((l) => l.from === from && l.to === to)!
              return (
                <button className="proof" key={id} onClick={() => show(evidence)}>
                  {lookup(from).name} · Line {evidence.line} → {lookup(to).name}
                </button>
              )
            })}
            <button className="primary" onClick={() => focus(selected)}>
              Focus module
            </button>
          </section>
        )}
        {cycle(selected) && (
          <section className="cycle-info">
            <h3>Dependency cycle</h3>
            <p>
              These components depend on each other, directly or through other files. That can make it
              harder to change or test one in isolation.
            </p>
            {data.graph.links
              .filter((e) => e.basis !== 'STRUCTURAL' && group.has(e.from) && group.has(e.to))
              .map((e, i) => (
                <button key={i} className="proof" onClick={() => show(e)}>
                  {lookup(e.from).name} → {lookup(e.to).name} · {e.path}, Line {e.line}
                </button>
              ))}
            <p>
              {cycle(selected)!
                .map((id) => lookup(id).name)
                .join(', ')}
            </p>
          </section>
        )}
        <section>
          <h3>{dependents.length ? 'Potential impact' : 'Used by'}</h3>
          {!dependents.length && (
            <p>
              No local dependents found in the analyzed files.{' '}
              {limited && 'Coverage is incomplete. Some files or references are outside this analysis.'}
            </p>
          )}
          {dependents.map((v) => (
            <button
              className="proof"
              key={v.id}
              onClick={() => {
                setDirect(false)
                setRoot(selected)
                setDirection('usedBy')
                setSelected(v.id)
              }}
            >
              {lookup(v.id).name} · {v.distance === 1 ? 'direct' : v.distance + ' steps'}
            </button>
          ))}
          {dependents.length > 0 && (
            <p>Based on resolved references. A change may affect these components.</p>
          )}
        </section>
        {data.graph.issues
          .filter((i) => i.path === item.path)
          .map((i, k) => (
            <p key={k}>
              {i.problem.toLowerCase()} · {i.detail} (line {i.line})
            </p>
          ))}
      </aside>
      {heat && (
        <Heatmap
          data={data}
          close={() => setHeat(false)}
          pick={(path) => {
            setHeat(false)
            const match = modules.find((n) => n.path === path)
            if (match) {
              setQuery('')
              focus(match.id)
            } else show({ path, line: 1 })
          }}
        />
      )}
    </div>
  )
}

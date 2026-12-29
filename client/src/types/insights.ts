import type { Example, Item, Link } from './snapshot'
import type { Entry } from '../api/github'

export function fileMetrics(data: Example) {
  const byId = new Map(data.graph.nodes.map((n) => [n.id, n.path]))
  const cycles = new Set(data.cycles.flat().map((id) => byId.get(id)))
  const neighbors = new Map(
    Object.keys(data.files).map((path) => [
      path,
      { incoming: new Set<string>(), outgoing: new Set<string>() },
    ]),
  )
  for (const link of data.graph.links) {
    if (link.basis === 'STRUCTURAL') continue
    const a = byId.get(link.from)!,
      b = byId.get(link.to)!
    if (a === b) continue
    neighbors.get(a)?.outgoing.add(b)
    neighbors.get(b)?.incoming.add(a)
  }
  const encoder = new TextEncoder()
  return Array.from(neighbors, ([path, { incoming, outgoing }]) => {
    const source = data.files[path]
    const lines = source ? source.split(/\r\n?|\n/).length - Number(/[\r\n]$/.test(source)) : 0
    return {
      path,
      lines,
      bytes: encoder.encode(source).length,
      cycle: cycles.has(path),
      incoming: incoming.size,
      outgoing: outgoing.size,
      connections: incoming.size + outgoing.size,
    }
  })
}

function parents(path: string) {
  const names: string[] = []
  for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) names.push(path.slice(0, i + 1))
  return names
}

// Compare entire eligible trees, independently of GitHub's merge-base patch or pagination.
export function treeDelta(before: Entry[], after: Entry[]) {
  const index = (entries: Entry[]) => new Map(entries.map((e) => [e.path, e]))
  const a = index(before),
    b = index(after)
  const files = new Map<string, string>(),
    folders = new Map<string, string>()
  const left = new Set<string>(),
    right = new Set<string>()
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const old = a.get(path),
      current = b.get(path)
    const dirs = parents(path)
    for (const dir of dirs) {
      if (old) left.add(dir)
      if (current) right.add(dir)
    }
    if (old?.sha === current?.sha && old?.mode === current?.mode) continue
    files.set(path, !old ? 'Added' : !current ? 'Removed' : 'Modified')
    for (const dir of dirs) folders.set(dir, 'Modified')
  }
  for (const dir of folders.keys()) {
    if (!left.has(dir)) folders.set(dir, 'Added')
    if (!right.has(dir)) folders.set(dir, 'Removed')
  }
  return { files, folders }
}

export type EvidenceGraph = Pick<Example, 'graph' | 'routes'>

function relationships(data: EvidenceGraph, changed: Set<string>) {
  const nodes = new Map(data.graph.nodes.map((n) => [n.id, n]))
  const services = new Map(data.graph.nodes.filter((n) => n.kind === 'SERVICE').map((n) => [n.id, n]))
  const edges = new Map<string, Link>()
  for (const edge of data.graph.links) {
    if (edge.basis === 'STRUCTURAL' && edge.relation !== 'build context') continue
    const key = JSON.stringify([edge.from, edge.to, edge.relation, edge.basis, edge.path])
    if (!edges.has(key)) edges.set(key, edge)
  }
  // A node may be reachable from several edited files. Keep its nearest witness.
  const affected = new Map<string, { item: Item; source: Item; distance: number }>()
  for (const source of nodes.values()) {
    if (!changed.has(source.path) || !data.routes[source.id]) continue
    for (const { id, distance } of Object.values(data.routes[source.id].usedBy)) {
      const item = nodes.get(id)!
      if (changed.has(item.path) || distance >= (affected.get(id)?.distance ?? Infinity)) continue
      affected.set(id, { item, source, distance })
    }
  }
  return { nodes, edges, services, affected }
}

export function graphDelta(before: EvidenceGraph, after: EvidenceGraph, changed: Set<string>) {
  const left = relationships(before, changed),
    right = relationships(after, changed)
  const rows = (side: typeof left, other: typeof left, added: boolean) =>
    Array.from(side.edges, ([key, link]) => {
      const from = side.nodes.get(link.from)!,
        to = side.nodes.get(link.to)!
      const same = other.edges.has(key)
      if (same && (!added || (!changed.has(from.path) && !changed.has(to.path)))) return []
      return [{ from, to, link, change: same ? 'Retained' : added ? 'Added' : 'Removed', after: added }]
    }).flat()
  const services = (side: typeof left, other: typeof left) =>
    [...side.services.values()].filter((n) => !other.services.has(n.id))
  const affected = new Map(left.affected)
  for (const [key, value] of right.affected)
    if (value.distance <= (affected.get(key)?.distance ?? Infinity)) affected.set(key, value)
  return {
    edges: [...rows(left, right, false), ...rows(right, left, true)],
    added: services(right, left),
    removed: services(left, right),
    affected: [...affected.values()]
      .sort((a, b) => a.distance - b.distance)
      .map((value) => ({ ...value, after: right.affected.get(value.item.id) === value })),
  }
}

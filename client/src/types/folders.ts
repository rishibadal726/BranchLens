import type { Example, Item, Link } from './snapshot'

// Project actual references onto siblings. A shared parent alone is never a dependency.
export function folderMap({ nodes, links }: Example['graph'], parent: Item) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const children = new Map(
    links
      .filter((l) => l.from === parent.id && l.relation === 'contains')
      .map((l) => [l.to, byId.get(l.to)!]),
  )
  function child(id: string) {
    const path = byId.get(id)?.path
    if (!path?.startsWith(parent.path)) return
    const slash = path.indexOf('/', parent.path.length)
    return children.get(slash < 0 ? 'file:' + path : path.slice(0, slash + 1))
  }
  const edges: Link[] = []
  const degree = new Map<string, number>()
  for (const l of links) {
    if (l.basis === 'STRUCTURAL') continue
    const a = child(l.from),
      b = child(l.to)
    if (!a || !b || a === b) continue
    edges.push({ ...l, from: a.id, to: b.id })
    for (const n of [a, b]) degree.set(n.id, (degree.get(n.id) ?? 0) + 1)
  }
  const items = [...children.values()].sort(
    (a, b) =>
      (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
      Number(b.kind === 'FOLDER') - Number(a.kind === 'FOLDER') ||
      a.name.localeCompare(b.name),
  )
  return { items, edges }
}

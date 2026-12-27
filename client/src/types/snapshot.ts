export type Item = {
  id: string
  name: string
  kind: string
  path: string
  line: number
  language: string
}
export type Location = { path: string; line: number }
export type Link = Location & { from: string; to: string; basis: string; relation: string }
export type Visit = { id: string; distance: number; predecessor: string }
export type Direction = 'uses' | 'usedBy'
export type Example = {
  summary: import('../api/github').Summary
  files: Record<string, string>
  graph: {
    nodes: Item[]
    links: Link[]
    technologies: (Location & { name: string })[]
    coverage: Record<string, string>
    issues: (Location & { problem: string; detail: string })[]
  }
  cycles: string[][]
  routes: Record<string, Record<Direction, Record<string, Visit>>>
}

export function routeTo(visits: Record<string, Visit>, target: string) {
  const path = [target]
  while (visits[path[0]]) path.unshift(visits[path[0]].predecessor)
  return path
}

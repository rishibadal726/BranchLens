import type { Example, Item } from '../types/snapshot'

// Keep names, snippets, commit IDs and paths in the tab. The API accepts only
// fixed categories. Slot values are substituted locally after the model replies.
export type Evidence = {
  kind: string
  facts: string[]
  slots: Record<string, string>
}

const list = (values: string[]) => new Intl.ListFormat('en').format([...new Set(values)].slice(0, 3))

export function itemEvidence(data: Example, item: Item): Evidence {
  const { nodes, links, technologies, coverage } = data.graph
  const project = item.kind === 'REPOSITORY'
  const folder = item.kind === 'FOLDER'
  const group = folder || project
  const includes = (path: string) => (group ? path.startsWith(item.path) : path === item.path)
  const files = nodes.filter((n) => n.kind === 'FILE' && includes(n.path))
  const parts = nodes.filter(
    (n) =>
      ['SERVICE', 'CLASS', 'MODULE'].includes(n.kind) &&
      (group || item.kind === 'FILE' ? includes(n.path) : item.id === n.id),
  )
  const ids = new Set(parts.map((n) => n.id))
  const index = new Map(nodes.map((n) => [n.id, n]))
  const label = (id: string) => index.get(id)!.name
  const slots: Record<string, string> = { item: project ? 'the project' : item.name }
  const facts: string[] = []
  function add(code: string, slot: string, values: string[]) {
    if (!values.length) return
    slots[slot] = list(values)
    facts.push(code)
  }
  if (group)
    add(
      'CONTAINS',
      'files',
      files.map((n) => n.path),
    )
  if (group || item.kind === 'FILE')
    add(
      'SERVICES',
      'services',
      parts.filter((n) => n.kind === 'SERVICE').map((n) => n.name),
    )
  add(
    'BUILD',
    'folder',
    links.filter((l) => l.relation === 'build context' && l.from === item.id).map((l) => l.to),
  )
  add(
    'BUILDS',
    'service',
    links.filter((l) => l.relation === 'build context' && l.to === item.id).map((l) => label(l.from)),
  )
  if (item.kind !== 'SERVICE') {
    add(
      'STACK',
      'stack',
      technologies.filter((t) => includes(t.path)).map((t) => t.name),
    )
    add(
      'LANGUAGE',
      'languages',
      files.map((n) => n.language).filter((l) => l && l !== 'Unknown'),
    )
    if (!project)
      add(
        'DEFINES',
        'symbols',
        files.flatMap((f) => data.summary.files[f.path]?.declarations.map((s) => s.name) ?? []),
      )
  }
  const edges = links.filter((l) => l.basis !== 'STRUCTURAL')
  const local = edges.find((e) => ids.has(e.from) && ids.has(e.to))
  if (local) {
    slots.from = label(local.from)
    slots.to = label(local.to)
    facts.push(local.basis === 'DECLARED' ? 'SERVICE_EDGE' : 'EDGE')
    const next = edges.find((e) => e.basis === 'DECLARED' && e.from === local.to && ids.has(e.to))
    if (next) {
      slots.next = label(next.to)
      facts.push('NEXT_SERVICE')
    }
  }
  add(
    item.kind === 'SERVICE' ? 'DECLARED' : 'USES',
    'uses',
    edges.filter((e) => ids.has(e.from) && !ids.has(e.to)).map((e) => label(e.to)),
  )
  add(
    'USERS',
    'users',
    edges.filter((e) => ids.has(e.to) && !ids.has(e.from)).map((e) => label(e.from)),
  )
  if (!group && data.cycles.some((c) => c.some((id) => ids.has(id)))) facts.push('CYCLE')
  const doc = data.summary.documentation
  if (doc && includes(doc.path)) {
    facts.push('DOCUMENTATION')
    const note = data.files[doc.path]?.split(/\r\n?|\n/)[doc.line - 1] ?? ''
    if (/\b(storefront|e-commerce|online store)\b/i.test(note)) facts.push('STOREFRONT')
    if (/\b(data visualization|visualize data)\b/i.test(note)) facts.push('VISUALIZATION')
    if (/\blibrary (for|to)\b/i.test(note)) facts.push('LIBRARY')
  }
  if (!group && item.kind !== 'SERVICE') {
    const role = data.summary.files[item.path]?.role ?? ''
    if (/declare a route|map route names/.test(role)) facts.push('ROUTES')
    if (/render .+ (in the interface|elements)/.test(role)) facts.push('RENDER')
    if (/add the results|add values|round numeric|subtract the result/.test(role))
      facts.push('CALCULATE')
    if (/filter (items|values)/.test(role)) facts.push('FILTER')
    if (role.includes('sort results')) facts.push('SORT')
    if (item.language === 'SQL' && /define the .+ (table|view|index)/.test(role)) facts.push('TABLE')
    if (
      coverage[item.path] === 'ANALYZED' &&
      /^\s*(?:plt|ax)\.(?:plot|scatter|bar|hist)\(/m.test(data.files[item.path])
    )
      facts.push('CHART')
    if (['SKIPPED', 'STRUCTURE_ONLY'].includes(coverage[item.path])) facts.push('LIMITED')
  }
  return { kind: item.kind, facts, slots }
}

type Result = { status: string; text: string }
// Each immutable Example belongs to a single revision and selection, including the three demo snapshots.
type Entry = { expires: number; request: Promise<Result>; text?: string; local: boolean }
const cache = new WeakMap<Example, Map<string, Entry>>()

function current(data: Example, id: string) {
  const entries = cache.get(data)
  const entry = entries?.get(id)
  if (entry && entry.expires <= Date.now()) {
    entries?.delete(id)
    return undefined
  }
  return entry
}

export function savedExplanation(data: Example, id: string) {
  const entry = current(data, id)
  return { text: entry?.text ?? '', local: entry?.local ?? true }
}

export function preferLocal(data: Example, id: string, local: boolean) {
  const entry = current(data, id)
  if (entry) entry.local = local
}

export function explanation(data: Example, id: string, evidence: Evidence) {
  let entries = cache.get(data)
  if (!entries) {
    entries = new Map()
    cache.set(data, entries)
  }
  const hit = current(data, id)
  if (hit) return hit.request
  const entry: Entry = {
    expires: Date.now() + 60 * 60 * 1000,
    local: true,
    request: generate(evidence).then((result) => {
      if (result.status === 'gemini') {
        entry.text = result.text
        entry.local = false
      } else if (entries.get(id) === entry) entries.delete(id)
      return result
    }),
  }
  entries.set(id, entry)
  if (entries.size > 256) entries.delete(entries.keys().next().value!)
  return entry.request
}

async function generate({ kind, facts, slots }: Evidence): Promise<Result> {
  try {
    const response = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, facts: [...new Set(facts)].slice(0, 16), consent: true }),
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(14000),
    })
    if (response.status === 429) return { status: 'quota', text: '' }
    if (!response.ok) throw new Error()
    const result = (await response.json()) as Result
    if (result.status !== 'gemini') return { status: result.status, text: '' }
    if (
      typeof result.text !== 'string' ||
      result.text.length > 1100 ||
      /[<>\u0000-\u001f]/.test(result.text)
    )
      throw new Error()
    const text = result.text.replace(/\[([a-z]+)\]/g, (_, slot) => {
      if (!Object.hasOwn(slots, slot)) throw new Error()
      return slots[slot]
    })
    if (!text.trim()) throw new Error()
    return { status: 'gemini', text }
  } catch {
    return { status: 'unavailable', text: '' }
  }
}

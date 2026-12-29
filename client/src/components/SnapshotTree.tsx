import { useDeferredValue, useMemo, useState } from 'react'
import { File, Folder, FolderOpen } from 'lucide-react'
import { Filter } from './Common'
import type { Live } from '../api/github'
import type { Item } from '../types/snapshot'

// Include eligible but unsubmitted paths without fetching any more source.
export function SnapshotTree({
  live,
  pick,
  selected,
}: {
  live: Live
  pick: (item: Item) => void
  selected: string
}) {
  const [query, search] = useState('')
  const [open, setOpen] = useState<string[]>([])
  const [limit, setLimit] = useState(100)
  const needle = useDeferredValue(query.trim().toLowerCase())
  const paths = live.preview.eligible
  const indexed = useMemo(() => new Map(live.data.graph.nodes.map((n) => [n.id, n])), [live])
  const rows = useMemo(() => {
    const expanded = new Set(open)
    const entries = new Map<string, Item>()
    for (const { path } of paths) {
      if (needle && !path.toLowerCase().includes(needle)) continue
      const segments = path.split('/')
      let prefix = ''
      for (const [i, name] of segments.entries()) {
        const dir = i < segments.length - 1
        prefix += name + (dir ? '/' : '')
        const id = dir ? prefix : 'file:' + prefix
        if (!entries.has(id))
          entries.set(
            id,
            indexed.get(id) ?? {
              id,
              path: prefix,
              kind: dir ? 'FOLDER' : 'FILE',
              name,
              line: 0,
              language: '',
            },
          )
        if (dir && !needle && !expanded.has(prefix)) break
      }
    }
    return [...entries.values()].sort((a, b) => a.path.localeCompare(b.path))
  }, [open, needle, paths, indexed])
  return (
    <>
      <h2>Files</h2>
      <Filter
        label="Search files"
        value={query}
        set={(v) => {
          search(v)
          setLimit(100)
        }}
      />
      <div className="list snapshot-tree">
        {rows.slice(0, limit).map((n) => {
          const folder = n.kind === 'FOLDER'
          const expanded = !!needle || open.includes(n.path)
          const Icon = !folder ? File : expanded ? FolderOpen : Folder
          const depth = n.path.replace(/\/$/, '').split('/').length - 1
          return (
            <button
              key={n.id}
              className={folder ? 'folder' : ''}
              style={{ paddingLeft: 7 + Math.min(depth, 4) * 12 }}
              aria-expanded={folder ? expanded : undefined}
              aria-current={n.id === selected || undefined}
              title={n.path}
              onClick={() => {
                pick(n)
                if (folder) {
                  if (needle) {
                    search('')
                    setOpen(
                      rows
                        .filter((r) => r.kind === 'FOLDER' && n.path.startsWith(r.path))
                        .map((r) => r.path),
                    )
                  } else setOpen(expanded ? open.filter((id) => id !== n.path) : [...open, n.path])
                }
              }}
            >
              <Icon />
              <span>
                {n.name}
                {!indexed.has(n.id) && !folder && <small>Not analyzed</small>}
              </span>
            </button>
          )
        })}
        {!rows.length && <p role="status">No matching files.</p>}
        {rows.length > limit && <button onClick={() => setLimit(limit + 100)}>Show more paths</button>}
      </div>
    </>
  )
}

import { useState } from 'react'
import { ArrowUpRight, File, Folder, FolderOpen } from 'lucide-react'
import { Filter, Modal } from '../components/Common'
import { ProjectSummary } from '../components/ProjectSummary'
import { Graph } from '../components/Graph'
import type { Item } from '../types/snapshot'
import type { ViewProps } from './Workspace'

export function Overview({ data, show }: ViewProps) {
  const { nodes, links, technologies, coverage, issues } = data.graph
  const files = nodes.filter((n) => n.kind === 'FILE')
  const services = nodes.filter((n) => n.kind === 'SERVICE')
  const serviceLinks = links.filter((e) => e.basis === 'DECLARED')
  const [item, setItem] = useState(services.find((s) => s.name === 'api')!)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[]>([])
  const [report, setReport] = useState(false)
  const children = (id: string) =>
    links
      .filter((e) => e.from === id && e.relation === 'contains')
      .map((e) => nodes.find((n) => n.id === e.to)!)
      .sort((a, b) => b.kind.localeCompare(a.kind) || a.name.localeCompare(b.name))
  const search = query.trim().toLowerCase()
  const match = (n: Item) => n.path.toLowerCase().includes(search)
  const service = item.kind === 'SERVICE'
  const directory = item.kind === 'FOLDER'
  const summary = data.summary.files[item.path]
  const context = (id: string) => links.find((e) => e.relation === 'build context' && e.from === id)?.to
  const folder = context(item.id)
  function serviceNote(service: Item) {
    const directory = context(service.id)
    if (!directory)
      return service.name === 'db' && technologies.some((t) => t.name === 'PostgreSQL')
        ? 'PostgreSQL'
        : 'Service'
    const languages = files
      .filter((f) => f.path.startsWith(directory) && coverage[f.path] === 'ANALYZED')
      .map((f) => f.language)
    const counts = new Map<string, number>()
    languages.forEach((language) => counts.set(language, (counts.get(language) ?? 0) + 1))
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Service'
  }
  const select = (id: string) => setItem(nodes.find((n) => n.id === id)!)
  const counts = Object.values(coverage)
  function tree(parent: string, depth = 0): React.ReactNode {
    return children(parent).map((n) => {
      const directory = n.kind === 'FOLDER'
      if (
        search &&
        !match(n) &&
        !(directory && files.some((f) => f.path.startsWith(n.path) && match(f)))
      )
        return null
      const expanded = !!search || open.includes(n.id)
      const Icon = !directory ? File : expanded ? FolderOpen : Folder
      return (
        <div key={n.id}>
          <button
            style={{ paddingLeft: 12 + depth * 16 }}
            className={directory ? 'folder' : ''}
            aria-current={n.id === item.id || undefined}
            aria-expanded={directory ? expanded : undefined}
            onClick={() => {
              setItem(n)
              if (!directory) return
              if (search) {
                setQuery('')
                setOpen(
                  nodes.filter((f) => f.kind === 'FOLDER' && n.path.startsWith(f.path)).map((f) => f.id),
                )
              } else setOpen(expanded ? open.filter((id) => id !== n.id) : [...open, n.id])
            }}
          >
            <Icon />
            {n.name}
          </button>
          {directory && expanded && tree(n.id, depth + 1)}
        </div>
      )
    })
  }
  function relations(outgoing: boolean) {
    const related = serviceLinks.filter((e) => (outgoing ? e.from : e.to) === item.id)
    if (!related.length) return null
    return (
      <section>
        <h3>{outgoing ? 'Depends on' : 'Used by'}</h3>
        {related.map((e) => {
          const id = outgoing ? e.to : e.from
          const name = services.find((n) => n.id === id)!.name
          return (
            <div key={id} className="related">
              <button onClick={() => select(id)}>
                <Folder />
                {name}
              </button>
              <button
                className="line-number"
                aria-label={'L' + e.line + ' · Show ' + name + ' reference'}
                onClick={() => show(e)}
              >
                L{e.line}
              </button>
            </div>
          )
        })}
      </section>
    )
  }
  return (
    <div className="columns">
      <aside className="sidebar">
        <h2>Files</h2>
        <Filter label="Search files" value={query} set={setQuery} />
        <div className="list">
          {tree('root')}
          {!files.some(match) && <p role="status">No matching files.</p>}
        </div>
        <section className="summary">
          <h3>Repository</h3>
          <p>
            {files.length} files · {services.length} services
          </p>
          <p>{technologies.map((t) => t.name).join(' · ')}</p>
          <button className="reference" onClick={() => setReport(true)}>
            Analysis coverage <ArrowUpRight />
          </button>
        </section>
      </aside>
      <section className="graph-panel dotted">
        <div className="graph-title">
          <h1>Architecture</h1>
          <p>From compose.yaml</p>
          <ProjectSummary data={data} show={show} />
        </div>
        <Graph
          architecture
          cards={['web', 'api', 'db'].map((name, depth) => {
            const service = services.find((n) => n.name === name)!
            return { item: service, depth, note: serviceNote(service) }
          })}
          links={serviceLinks}
          selected={item.id}
          pick={select}
        />
      </section>
      <aside className="details" aria-label="Selected component" aria-live="polite">
        <h2>{item.name}</h2>
        <p>{service ? 'Service' : directory ? 'Folder' : item.language + ' file'}</p>
        <p className="context">{data.summary.items[item.id] ?? summary?.role}</p>
        {!directory && (
          <section>
            <h3>{service ? 'Defined in' : 'Source'}</h3>
            <button className="reference" onClick={() => show(item)}>
              {item.path}
              {service && ':' + item.line} <ArrowUpRight />
            </button>
          </section>
        )}
        {service ? (
          <>
            <div className="group">
              {relations(true)}
              {relations(false)}
            </div>
            {folder && (
              <section>
                <h3>Source folder</h3>
                <button
                  className="reference"
                  onClick={() => {
                    setQuery('')
                    setOpen([folder])
                    document.querySelector<HTMLInputElement>('.filter input')?.focus()
                  }}
                >
                  {folder} <ArrowUpRight />
                </button>
              </section>
            )}
          </>
        ) : directory ? (
          <section>
            <h3>Contents</h3>
            {children(item.id).map((n) => (
              <button className="proof" key={n.id} onClick={() => setItem(n)}>
                {n.name}
              </button>
            ))}
          </section>
        ) : (
          <>
            {summary.comment && (
              <p className="context">
                Source note · “{data.files[item.path].split('\n')[summary.comment.line - 1].trim()}”{' '}
                <button className="reference" onClick={() => show(summary.comment!)}>
                  L{summary.comment.line}
                </button>
              </p>
            )}
            {!!summary.declarations.length && (
              <details className="explanation">
                <summary>Declaration hints</summary>
                {summary.declarations.map((s) => (
                  <button
                    className="proof"
                    key={s.line}
                    onClick={() => show({ path: item.path, line: s.line })}
                  >
                    {s.name} · L{s.line}
                  </button>
                ))}
              </details>
            )}
          </>
        )}
      </aside>
      {report && (
        <Modal title="Analysis coverage" close={() => setReport(false)}>
          <p>
            Local demo · {files.length} files across {new Set(files.map((n) => n.language)).size} file
            types
          </p>
          <p>
            {counts.filter((c) => c === 'ANALYZED').length} analyzed ·{' '}
            {counts.filter((c) => c === 'MANIFEST').length} manifests ·{' '}
            {counts.filter((c) => c === 'STRUCTURE_ONLY').length} structure only ·{' '}
            {counts.filter((c) => c === 'SKIPPED').length} skipped
          </p>
          <p>{Array.from(new Set(files.map((n) => n.language))).join(' · ')}</p>
          <h3>Technology evidence</h3>
          {technologies.map((t) => (
            <button
              key={t.name}
              className="proof"
              onClick={() => {
                setReport(false)
                show(t)
              }}
            >
              {t.name} · {t.path}:{t.line}
            </button>
          ))}
          <h3>Reference issues ({issues.length})</h3>
          {issues.map((i) => (
            <p key={i.path + i.line}>
              {i.problem.toLowerCase()} · {i.detail} at {i.path}:{i.line}
            </p>
          ))}
          <p>
            Service links follow Compose declarations. Import links are inferred from source paths.
            Neither proves a runtime call.
          </p>
        </Modal>
      )}
    </div>
  )
}

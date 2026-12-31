import { useState } from 'react'
import { BookOpenText } from 'lucide-react'
import { Analysis, documentationExcerpt } from './Analysis'
import { Modal } from './Common'
import { itemEvidence } from '../api/explanations'
import type { ViewProps } from '../pages/Workspace'
import type { Link } from '../types/snapshot'

export function ProjectSummary({ data, show, description }: ViewProps & { description?: string }) {
  const [open, setOpen] = useState(false)
  const { documentation, repository } = data.summary
  const note = documentation && documentationExcerpt(data, documentation)
  const nodes = new Map(data.graph.nodes.map((n) => [n.id, n]))
  const services = data.graph.nodes.filter((n) => n.kind === 'SERVICE')
  const code = data.graph.links.filter((e) => e.basis === 'INFERRED')
  function evidence(edge: Link) {
    const action = edge.basis === 'DECLARED' ? ' declares a dependency on ' : ' appears to use '
    return (
      <button
        className="proof"
        key={JSON.stringify(edge)}
        onClick={() => {
          setOpen(false)
          show(edge)
        }}
      >
        {nodes.get(edge.from)?.name}
        {action}
        {nodes.get(edge.to)?.name} · {edge.path}, Line {edge.line}
      </button>
    )
  }
  return (
    <>
      <button className="summary-toggle" onClick={() => setOpen(true)}>
        <BookOpenText /> Repository &amp; architecture summary
      </button>
      {open && (
        <Modal title="Repository overview" close={() => setOpen(false)}>
          {documentation && note ? (
            <p>
              “{note}”{' '}
              <button
                className="proof"
                onClick={() => {
                  setOpen(false)
                  show(documentation)
                }}
              >
                {documentation.path} · Line {documentation.line}
              </button>
            </p>
          ) : (
            <p>
              {description || 'The selected documentation does not describe the project’s purpose.'}
            </p>
          )}
          <Analysis data={data} identity="root" evidence={itemEvidence(data, nodes.get('root')!)}>
            <p>{repository}</p>
          </Analysis>
          {!!services.length && (
            <>
              <h3>Services</h3>
              <p>Compose defines {services.map((n) => n.name).join(', ')}.</p>
              {data.graph.links
                .filter((e) => e.basis === 'DECLARED')
                .slice(0, 5)
                .map(evidence)}
            </>
          )}
          <h3>Key code connections</h3>
          {code.length ? (
            code.slice(0, 5).map(evidence)
          ) : (
            <p>No code connections were resolved in this selection.</p>
          )}
          <p>
            These links come from configuration and code references. They don’t show which calls run.
          </p>
        </Modal>
      )}
    </>
  )
}

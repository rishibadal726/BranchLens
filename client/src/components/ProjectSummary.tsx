import { Analysis } from './Analysis'
import { itemEvidence } from '../api/explanations'
import type { ViewProps } from '../pages/Workspace'

export function ProjectSummary({ data, show, description }: ViewProps & { description?: string }) {
  const { documentation, repository, architecture } = data.summary
  const note =
    documentation &&
    data.files[documentation.path]
      ?.split(/\r\n?|\n/)
      [documentation.line - 1]?.trim()
      .slice(0, 200)
  return (
    <details className="explanation">
      <summary>Repository & architecture summary</summary>
      {documentation && note ? (
        <p>
          Documentation · “{note}”{' '}
          <button className="proof" onClick={() => show(documentation)}>
            {documentation.path} · Line {documentation.line}
          </button>
        </p>
      ) : (
        <p>
          {description
            ? 'GitHub description · ' + description
            : 'No clear project purpose was found in the selected documentation.'}
        </p>
      )}
      <Analysis
        data={data}
        identity="root"
        evidence={itemEvidence(
          data,
          data.graph.nodes.find((n) => n.kind === 'REPOSITORY')!,
        )}
      >
        <p>{repository}</p>
        <p>{architecture}</p>
      </Analysis>
    </details>
  )
}

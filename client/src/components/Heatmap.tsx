import { useMemo, useState } from 'react'
import { Modal } from './Common'
import { fileMetrics } from '../types/insights'
import type { Example } from '../types/snapshot'

const measures = {
  connections: 'Connections',
  incoming: 'Used by',
  outgoing: 'Uses',
  lines: 'Source lines',
  bytes: 'UTF-8 bytes',
}
export function Heatmap({
  data,
  close,
  pick,
}: {
  data: Example
  close: () => void
  pick: (path: string) => void
}) {
  const [measure, set] = useState<keyof typeof measures>('connections')
  const rows = useMemo(() => fileMetrics(data), [data])
  const sorted = [...rows].sort((a, b) => b[measure] - a[measure] || a.path.localeCompare(b.path))
  const max = sorted[0]?.[measure] ?? 0
  return (
    <Modal
      title="File connections and size"
      close={close}
      footer={
        <button className="proof" onClick={close}>
          Close
        </button>
      }
    >
      <p>
        Compare files in this selection. Darker green means a higher count for the chosen measure. Large
        or well-connected files can be perfectly healthy.
      </p>
      <label className="measure">
        Color by
        <select value={measure} onChange={(e) => set(e.target.value as keyof typeof measures)}>
          {Object.entries(measures).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="scale">
        <span>0</span>
        <span>Low</span>
        <span>Mid</span>
        <span>High</span> Max {max}
      </p>
      <p>
        Connections count other files used and files using this one, once per direction. Cycle means a
        component leads back to itself. Zero can also mean incomplete coverage. Lines include blanks and
        comments.
      </p>
      <div className="heatmap">
        {sorted.map((row) => (
          <button
            key={row.path}
            data-level={Math.ceil((row[measure] * 3) / (max || 1))}
            onClick={() => pick(row.path)}
          >
            <strong>
              {row.path} {row.cycle && '· Cycle'}
            </strong>
            <b>{row[measure]}</b>
            <small>
              {row.incoming} in · {row.outgoing} out · {row.lines} {row.lines === 1 ? 'line' : 'lines'}{' '}
              · {row.bytes} {row.bytes === 1 ? 'byte' : 'bytes'} ·{' '}
              {data.graph.coverage[row.path] === 'STRUCTURE_ONLY'
                ? 'Structure mapped. Detailed dependencies unavailable.'
                : data.graph.coverage[row.path].toLowerCase().replaceAll('_', ' ')}
            </small>
          </button>
        ))}
      </div>
    </Modal>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { FileCode } from 'lucide-react'
import type { Example, Item, Location } from '../types/snapshot'
import {
  explanation,
  itemEvidence,
  preferLocal,
  savedExplanation,
  type Evidence,
} from '../api/explanations'
import { Modal } from './Common'

const reasons: Record<string, string> = {
  disabled: 'Gemini is off on this server.',
  quota: 'Gemini reached its request limit. Try again later.',
  timeout: 'Gemini took too long to respond.',
  busy: 'Another explanation is in progress.',
  unavailable: 'Gemini is temporarily unavailable.',
  visitor: 'Your AI explanation limit has been reached.',
  daily: 'Today’s AI allowance has been reached. Please try again tomorrow.',
  insufficient: 'There is too little evidence for an AI explanation.',
}

type Props = { data: Example; identity: string; evidence: Evidence; children: ReactNode }

// Only the server knows whether public quota tracking and Gemini are available.
let availability: Promise<boolean> | undefined
function useExplanations() {
  const hosted = import.meta.env.VITE_HOSTED === 'true'
  const [enabled, setEnabled] = useState(!hosted)
  useEffect(() => {
    if (!hosted) return
    availability ??= fetch('/api/features', {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
      .then(async (r) => r.ok && (await r.json()).gemini === true)
      .catch(() => false)
    void availability.then(setEnabled)
  }, [hosted])
  return enabled
}

export function Analysis(props: Props) {
  return <Explanation key={props.identity} {...props} />
}

function Explanation({ data, identity, evidence, children }: Props) {
  const [confirm, setConfirm] = useState(false)
  const [status, setStatus] = useState('local')
  const [saved] = useState(() => savedExplanation(data, identity))
  const [text, setText] = useState(saved.text)
  const [local, setLocal] = useState(saved.local)
  const enough =
    useExplanations() && evidence.facts.some((f) => !['LANGUAGE', 'LIMITED', 'CONTAINS'].includes(f))
  async function request() {
    setConfirm(false)
    setStatus('loading')
    const result = await explanation(data, identity, evidence)
    setStatus(result.status)
    setText(result.text)
    setLocal(!result.text)
  }
  return (
    <section className="analysis">
      <h3>Analysis</h3>
      {local ? children : <p className="context">{text}</p>}
      {enough && (
        <div className="assist">
          <span>{local ? 'Local analysis' : 'Gemini-assisted'}</span>
          {text ? (
            <button
              onClick={() => {
                preferLocal(data, identity, !local)
                setLocal(!local)
              }}
            >
              {local ? 'Show Gemini explanation' : 'Show local analysis'}
            </button>
          ) : (
            <button aria-live="polite" disabled={status === 'loading'} onClick={() => setConfirm(true)}>
              {status === 'loading' ? 'Generating explanation…' : 'Explain with Gemini'}
            </button>
          )}
        </div>
      )}
      {status !== 'local' && status !== 'gemini' && status !== 'loading' && (
        <p role="status">{reasons[status] ?? reasons.unavailable} Showing local analysis.</p>
      )}
      {confirm && (
        <Modal title="Explain with Gemini?" close={() => setConfirm(false)}>
          <p>
            Google receives only predefined facts about this selection, such as its type, dependency
            roles and detected operations. Names, source code, comments and patches aren’t sent to
            Google.
          </p>
          <p>
            Google may review free-tier inputs and outputs and use them to improve its products. Gemini
            can make mistakes. Check the linked evidence.
          </p>
          <div className="dialog-options">
            <button className="primary" onClick={request}>
              Generate explanation
            </button>
            <button onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </Modal>
      )}
    </section>
  )
}

// Read only the paragraph at the analyzer's documentation reference, in this tab.
export function documentationExcerpt(data: Example, note: Location) {
  const lines = data.files[note.path]?.split(/\r\n?|\n/) ?? []
  const paragraph = []
  for (const line of lines.slice(note.line - 1, note.line + 3)) {
    if (!/^[\p{L}\d]/u.test(line.trim())) break
    paragraph.push(line.trim())
  }
  const text = paragraph
    .join(' ')
    .replace(/\[([^\]]{1,120})\]\([^)]{1,300}\)/g, '$1')
    .replace(/\*\*|__/g, '')
  if (text.length <= 320) return text
  const stop = text.slice(0, 320).lastIndexOf('. ')
  return stop > 70 ? text.slice(0, stop + 1) : text.slice(0, 317).trimEnd() + '…'
}

type ItemProps = { data: Example; item: Item; show: (ref: Location) => void }
export function ItemAnalysis({ data, item, show }: ItemProps) {
  const project = item.kind === 'REPOSITORY'
  const folder = item.kind === 'FOLDER'
  const file = Object.hasOwn(data.summary.files, item.path) ? data.summary.files[item.path] : undefined
  const role = project ? data.summary.repository : (data.summary.items[item.id] ?? file?.role)
  const note = file?.comment
  const excerpt =
    note &&
    data.files[note.path]
      ?.split(/\r\n?|\n/)
      [note.line - 1]?.trim()
      .slice(0, 200)
  useEffect(() => {
    const details = document.querySelector('.details')
    if (details) details.scrollTop = 0
  }, [item.id])
  return (
    <>
      <Analysis data={data} identity={item.id} evidence={itemEvidence(data, item)}>
        <p className="context">
          {note && /^readme(?:\.|$)/i.test(item.name)
            ? 'From the README · “' + documentationExcerpt(data, note) + '”'
            : (role ?? 'No files in this folder have been analyzed yet.')}
        </p>
      </Analysis>
      {!folder && !project && file && (
        <section className="source-link">
          <h3>View source code</h3>
          <button className="reference" onClick={() => show(item)}>
            {item.path}
            <FileCode />
          </button>
          {(note || file.declarations.length > 0) && (
            <details className="explanation" key={item.id}>
              <summary>Supporting evidence</summary>
              {note && (
                <button className="proof" onClick={() => show(note)}>
                  Line {note.line} · {excerpt}
                </button>
              )}
              {file.declarations.map((s) => (
                <button
                  className="proof"
                  key={s.line}
                  onClick={() => show({ path: item.path, line: s.line })}
                >
                  Line {s.line} · {s.name}
                </button>
              ))}
            </details>
          )}
        </section>
      )}
    </>
  )
}

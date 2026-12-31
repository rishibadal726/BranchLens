import { CommitPoint } from '../components/CommitPoint'
import { Impact } from '../components/Impact'
import { ChangeSummary } from '../components/ChangeSummary'
import { useState, useMemo } from 'react'
import { ArrowLeft, File, GitBranch } from 'lucide-react'
import { diffLines } from 'diff'
import type { Example } from '../types/snapshot'
import { BranchSelect, Filter } from '../components/Common'

// Authored demo history. All three snapshots share the same first three commits.
const commits: Record<string, string[]> = {
  main: [],
  'feature/search': ['Add product search', 'Index product names'],
  'fix/cart': ['Round totals to cents'],
}
const shared = ['Create storefront', 'Add cart', 'Connect API']

function History({ base, compare }: { base: string; compare: string }) {
  const [message, select] = useState('')
  const same = base === compare
  const bottom = !same && (compare === 'main' ? base : compare)
  const top = bottom === base ? compare : base
  const summary = (branch: string) => branch + ' · ' + (commits[branch].join(', ') || 'shared history')
  return (
    <>
      <div
        className="history dotted"
        role="group"
        aria-label={shared.join(', ') + '. ' + summary(top) + (bottom ? '. ' + summary(bottom) : '')}
      >
        <div className="lanes">
          <span>{top}</span>
          {bottom && <span>{bottom}</span>}
        </div>
        <svg viewBox="0 0 720 180" role="group" aria-label="Demo commits">
          <path d="M30 44 H680" stroke="#868e86" strokeWidth="3" />
          <path d={'M30 44 H' + (310 + commits[top].length * 145)} stroke="#343c38" strokeWidth="3" />
          {[...shared, ...commits[top]].map((label, i) => (
            <CommitPoint key={label} x={30 + i * 140} y={44} label={label} select={() => select(label)}>
              <circle r="10" fill="#343c38" />
            </CommitPoint>
          ))}
          {bottom && (
            <>
              <path
                d={'M310 44 Q345 136 418 136 H' + (320 + commits[bottom].length * 145)}
                fill="none"
                stroke="var(--pine)"
                strokeWidth="3"
              />
              {commits[bottom].map((label, i) => (
                <CommitPoint
                  key={label}
                  x={465 + i * 145}
                  y={136}
                  label={label}
                  select={() => select(label)}
                >
                  <circle r="10" fill="var(--pine)" />
                </CommitPoint>
              ))}
            </>
          )}
        </svg>
      </div>
      <p role="status" className="commit-info">
        Illustrative demo history · {message || 'Select a dot to read its commit message.'}
      </p>
    </>
  )
}

function differences(a: Example, b: Example) {
  const paths = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])].sort(
    (a, b) => Number(b.startsWith('web/')) - Number(a.startsWith('web/')) || a.localeCompare(b),
  )
  return paths
    .filter((path) => a.files[path] !== b.files[path])
    .map((path) => {
      const changes = diffLines(a.files[path] ?? '', b.files[path] ?? '')
      const total = (kind: 'added' | 'removed') =>
        changes.reduce((sum, part) => sum + (part[kind] ? part.count : 0), 0)
      return { path, added: total('added'), removed: total('removed'), changes }
    })
}

export function Branches({ examples, branch }: { examples: Record<string, Example>; branch: string }) {
  const [query, setQuery] = useState('')
  const [base, setBase] = useState('main')
  const [compare, setCompare] = useState(branch === 'main' ? 'feature/search' : branch)
  const names = Object.keys(examples)
  const filtered = names.filter((n) => n.includes(query.toLowerCase().trim()))
  const files = useMemo(() => differences(examples[base], examples[compare]), [examples, base, compare])
  const changes = useMemo(
    () =>
      files.map((f) => ({
        filename: f.path,
        additions: f.added,
        deletions: f.removed,
        status: !(f.path in examples[base].files)
          ? 'added'
          : !(f.path in examples[compare].files)
            ? 'removed'
            : 'modified',
        patch: f.changes
          .filter((part) => part.added || part.removed)
          .flatMap((part) =>
            part.value
              .trimEnd()
              .split('\n')
              .map((line) => (part.added ? '+' : '-') + line),
          )
          .join('\n'),
      })),
    [files, examples, base, compare],
  )
  return (
    <div className="columns branches">
      <aside className="sidebar">
        <h2>Branches</h2>
        <Filter label="Find a branch" value={query} set={setQuery} />
        <div className="list">
          {filtered.map((name) => (
            <button
              key={name}
              aria-current={compare === name || undefined}
              onClick={() => setCompare(name)}
            >
              <GitBranch />
              {name}
              {name === 'main' && <span className="badge">Default</span>}
            </button>
          ))}
          {!filtered.length && <p role="status">No matching branches.</p>}
        </div>
      </aside>
      <section className="comparison">
        <h1>Compare branches</h1>
        <div className="selectors">
          <BranchSelect label="Base" names={names} value={base} set={setBase} />
          <button
            aria-label="Swap branches"
            onClick={() => {
              setBase(compare)
              setCompare(base)
            }}
          >
            <ArrowLeft />
          </button>
          <BranchSelect label="Compare" names={names} value={compare} set={setCompare} />
        </div>
        <History key={base + ':' + compare} base={base} compare={compare} />
        {!!files.length && (
          <ChangeSummary
            comparison={base + '...' + compare}
            data={examples[base]}
            revision={'the ' + base + ' snapshot'}
            files={changes}
          />
        )}
        {!!files.length && (
          <details className="snapshot-box" key={base + ':' + compare} open>
            <summary>What could be affected?</summary>
            <Impact
              key={base + compare}
              left={examples[base]}
              right={examples[compare]}
              changed={new Set(files.map((f) => f.path))}
            />
          </details>
        )}
        <div className="totals" aria-live="polite">
          <h2>
            {files.length} changed {files.length === 1 ? 'file' : 'files'}
          </h2>
          <b className="add">+{files.reduce((sum, f) => sum + f.added, 0)}</b>
          <b className="remove">−{files.reduce((sum, f) => sum + f.removed, 0)}</b>
        </div>
        {!files.length && (
          <p>These snapshots are identical. Choose another branch to compare changes.</p>
        )}
        {files.map((f) => (
          <details className="change" key={base + compare + f.path}>
            <summary>
              <File />
              <code>{f.path}</code>
              <b className="add">+{f.added}</b>
              <b className="remove">−{f.removed}</b>
            </summary>
            <pre tabIndex={0}>
              {f.changes.map((part, i) => (
                <span key={i} className={part.added ? 'added' : part.removed ? 'removed' : ''}>
                  {part.value
                    .replace(/\n$/, '')
                    .split('\n')
                    .map((line) => (part.added ? '+ ' : part.removed ? '− ' : '  ') + line + '\n')
                    .join('')}
                </span>
              ))}
            </pre>
          </details>
        ))}
      </section>
    </div>
  )
}

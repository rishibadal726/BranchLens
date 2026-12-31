import { Analysis } from './Analysis'
import { useMemo } from 'react'
import type { Change } from '../api/github'
import type { Example } from '../types/snapshot'

const format = new Intl.ListFormat('en')
const list = (names: string[], limit = 3) => format.format([...new Set(names)].slice(0, limit))

// Inspect only visible changed lines. Keep additions and removals separate from intent.
function describeChanges(
  data: Example,
  files: Change[],
  revision: string,
  partial: boolean,
  related: boolean,
) {
  const paths = new Set(files.flatMap((f) => [f.filename, f.previous_filename]))
  const changes = files.map((f) => f.filename)
  const total = (key: 'additions' | 'deletions') => files.reduce((sum, f) => sum + f[key], 0)
  const edits = new Map<string, string[]>()
  function record(action: string, name: string) {
    const group = edits.get(action) ?? []
    group.push(name)
    edits.set(action, group)
  }
  const facts = new Set(['CHANGES'])
  const symbols: string[] = []
  if (partial) facts.add('LIMITED')
  const imports = new Set<string>()
  let added = 0,
    removed = 0
  for (const file of files) {
    const plus = new Set<string>(),
      minus = new Set<string>()
    for (const line of (file.patch ?? '').split('\n')) {
      if (!/^[+-]/.test(line) || line.length > 450) continue
      const text = line.slice(1).trim()
      const hints = line.startsWith('+') ? plus : minus
      if (
        /^(?:import\b|from\s+\S+\s+import|(?:const|var|let)\s+\w+\s*=\s*require\(|depends_on\s*:)/.test(
          text,
        )
      ) {
        imports.add(file.filename)
        if (line.startsWith('+')) added++
        else removed++
      }
      if (/^(?:#|\/\/|\*)/.test(text)) continue
      if (/\b(?:Math\.)?round\(/.test(text)) {
        const cents = /Math\.round\([^()]*\*\s*100\)\s*\/\s*100\b|\bround\(.*?,\s*2\)/.test(text)
        hints.add(cents ? 'rounding to two decimal places' : 'rounding')
      }
      if (text.includes('.filter(')) hints.add('filtering')
      if (text.includes('.sort(')) hints.add('sorting')
      if (text.includes('useState(')) hints.add('local state')
      const sql = /^CREATE\s+(?:UNIQUE\s+)?(TABLE|INDEX|VIEW)\s+(\w+)/i.exec(text)
      if (sql) hints.add('the ' + sql[2] + ' ' + sql[1].toLowerCase())
      const declaration =
        /^(?:(?:export|pub)\s+)?(?:async\s+)?(?:function|class|def|fn|func|struct)\s+(\w+)/.exec(text)
      if (declaration) hints.add('the ' + declaration[1] + ' declaration')
    }
    const hints = new Set([...plus, ...minus])
    if ([...hints].some((h) => h.startsWith('rounding'))) facts.add('ROUNDING')
    if (hints.has('filtering')) facts.add('CHANGE_FILTER')
    if (hints.has('sorting')) facts.add('CHANGE_SORT')
    if (hints.has('local state')) facts.add('STATE')
    for (const hint of hints) {
      if (/ (table|index|view)$/.test(hint)) facts.add('CHANGE_SQL')
      if (hint.endsWith(' declaration')) symbols.push(hint.slice(4, -12))
    }
    const newHints = [...plus].filter((h) => !minus.has(h))
    const oldHints = [...minus].filter((h) => !plus.has(h))
    const focus = (values: string[]) => {
      const behavior = values.filter((v) => !v.endsWith(' declaration'))
      return list((behavior.length ? behavior : values).slice(0, 2))
    }
    const name = file.filename.split('/').at(-1)!
    if (newHints.length) record('adds ' + focus(newHints), name)
    if (oldHints.length) record('removes ' + focus(oldHints), name)
    if (!newHints.length && !oldHints.length && plus.size) record('revises ' + focus([...plus]), name)
  }
  const details = Array.from(edits, ([action, names]) => action + ' in ' + list(names))
  const changed = !related ? [] : data.graph.nodes.filter((n) => paths.has(n.path) && data.routes[n.id])
  const users = new Set(changed.flatMap((n) => Object.keys(data.routes[n.id].usedBy)))
  const impact = data.graph.nodes.filter((n) => users.has(n.id) && !paths.has(n.path))
  const statuses = ['added', 'removed', 'modified', 'renamed'].flatMap((status) => {
    const count = files.filter((f) => f.status === status).length
    if (count && status !== 'renamed') facts.add(status.toUpperCase())
    return count ? [count + ' ' + status] : []
  })
  if (imports.size) facts.add('IMPORTS')
  if (impact.length) facts.add('USERS')
  if (symbols.length) facts.add('CHANGE_DECLARATION')
  const slots = {
    item: 'this comparison',
    files: list(changes),
    users: list(impact.map((n) => n.name)),
    symbols: list(symbols),
  }
  return {
    evidence: { kind: 'BRANCH', facts: [...facts], slots },
    lines: [
      (partial ? 'Visible changes' : 'Changes') +
        ' touch ' +
        list(changes) +
        (files.length > 3 ? ' and ' + (files.length - 3) + ' more' : '') +
        ' (' +
        (list(statuses, 4) || 'file updates') +
        ').',
      'The reported files have ' +
        total('additions') +
        ' added and ' +
        total('deletions') +
        ' removed lines.',
      details.length ? 'The patch ' + list(details) + '.' : '',
      imports.size
        ? 'Possible dependency edits in ' +
          list([...imports]) +
          ' include ' +
          added +
          ' added and ' +
          removed +
          ' removed import or configuration lines.'
        : '',
      impact.length
        ? 'Based on references in ' +
          revision +
          ', review ' +
          list(impact.map((n) => n.name)) +
          ' for potential effects.'
        : '',
    ],
  }
}

export function ChangeSummary({
  data,
  files,
  revision,
  comparison,
  partial = false,
  related = true,
}: {
  data: Example
  files: Change[]
  revision: string
  comparison: string
  partial?: boolean
  related?: boolean
}) {
  const { lines, evidence } = useMemo(
    () => describeChanges(data, files, revision, partial, related),
    [data, files, revision, partial, related],
  )
  return (
    <details className="explanation" open>
      <summary>Change summary</summary>
      <Analysis data={data} identity={'branch:' + comparison} evidence={evidence}>
        {lines[2] && <p>{lines[2]}</p>}
        <p>
          {lines[0]} {lines[1]}
        </p>
        {(lines[3] || lines[4]) && <p>{lines.slice(3).join(' ')}</p>}
      </Analysis>
    </details>
  )
}

import { Analysis } from './Analysis'
import { useMemo } from 'react'
import type { Change } from '../api/github'
import type { Example } from '../types/snapshot'

const format = new Intl.ListFormat('en')
const list = (names: string[], limit = 3) => format.format([...new Set(names)].slice(0, limit))

// Inspect only visible changed lines. Keep additions and removals separate from intent.
function describeChanges(data: Example, files: Change[], revision: string, partial: boolean) {
  const paths = new Set(files.flatMap((f) => [f.filename, f.previous_filename]))
  const changes = files.map((f) => f.filename)
  const total = (key: 'additions' | 'deletions') => files.reduce((sum, f) => sum + f[key], 0)
  const details: string[] = []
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
      if (/\b(?:Math\.)?round\(/.test(text)) hints.add('rounding')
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
    if (hints.has('rounding')) facts.add('ROUNDING')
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
    const name = file.filename.split('/').at(-1)
    if (newHints.length) details.push(name + ' adds ' + focus(newHints))
    else if (oldHints.length) details.push(name + ' removes ' + focus(oldHints))
    else if (plus.size) details.push(name + ' revises ' + focus([...plus]))
  }
  const changed = data.graph.nodes.filter((n) => paths.has(n.path) && data.routes[n.id])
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
      details.length
        ? 'The patches suggest that ' + list(details) + '.'
        : 'The available lines do not establish a specific behavior change.',
      imports.size
        ? 'Possible dependency edits in ' +
          list([...imports]) +
          ' include ' +
          added +
          ' added and ' +
          removed +
          ' removed import or configuration lines.'
        : 'No clear dependency edits were found in the available patches.',
      impact.length
        ? 'Based on references in ' +
          revision +
          ', review ' +
          list(impact.map((n) => n.name)) +
          ' for potential effects.'
        : 'The selection gives too little evidence to identify effects outside the changed files.',
    ],
  }
}

export function ChangeSummary({
  data,
  files,
  revision,
  comparison,
  partial = false,
}: {
  data: Example
  files: Change[]
  revision: string
  comparison: string
  partial?: boolean
}) {
  const { lines, evidence } = useMemo(
    () => describeChanges(data, files, revision, partial),
    [data, files, revision, partial],
  )
  return (
    <details className="explanation" open>
      <summary>Change summary</summary>
      <Analysis data={data} identity={'branch:' + comparison} evidence={evidence}>
        <p>{lines.slice(0, 2).join(' ')}</p>
        <p>{lines[2]}</p>
        <p>{lines.slice(3).join(' ')}</p>
      </Analysis>
    </details>
  )
}

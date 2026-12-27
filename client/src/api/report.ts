import type { Live } from './github'

export function report(live: Live) {
  // Select metadata explicitly. Never serialize the session, summary excerpts, diffs or issue details.
  const { preview, result, skipped } = live
  const { nodes, links, technologies, issues, coverage } = result.graph
  return {
    repository: preview.repo,
    revision: preview.commit.sha,
    languageBytes: preview.languages,
    eligible: preview.eligible.length,
    exclusions: preview.exclusions,
    unread: skipped.map((f) => f.path),
    partial:
      result.partial ||
      preview.eligible.length !== Object.keys(coverage).length ||
      Object.keys(preview.exclusions).length > 0,
    nodes,
    links,
    technologies,
    coverage,
    cycles: result.cycles,
    issues: issues.map(({ problem, path, line }) => ({ problem, path, line })),
  }
}
export function download(live: Live) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report(live), null, 2)], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'branchlens-' + live.preview.commit.sha.slice(0, 10) + '.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

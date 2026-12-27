import type { Example, Location } from '../types/snapshot'

export type Branch = { name: string; commit: { sha: string } }
export type Entry = { path: string; mode: string; sha: string; size: number; type: string }
export type Commit = {
  sha: string
  commit: { message: string; tree: { sha: string }; author?: { date: string; name: string } }
  parents: { sha: string }[]
}
export type Comparison = {
  status: string
  total_commits: number
  ahead_by: number
  behind_by: number
  merge_base_commit: Commit
  commits: Commit[]
  files?: Change[]
}
export type Change = {
  filename: string
  status: string
  additions: number
  deletions: number
  patch?: string
  previous_filename?: string
}
export type Target = { repo: string; sha?: string; branch?: string; selection?: string[] }
export type Preview = {
  repo: string
  description: string
  defaultBranch: string
  branch: string
  commit: Commit
  branches: Branch[]
  more: boolean
  languages: Record<string, number>
  eligible: Entry[]
  exclusions: Record<string, number>
  warnings: string[]
}
export type Summary = {
  items: Record<string, string>
  repository: string
  architecture: string
  documentation: Location | null
  files: Record<
    string,
    { role: string; declarations: { name: string; line: number }[]; comment: Location | null }
  >
}
export type Result = Omit<Example, 'files'> & {
  summary: Summary
  repository: string
  revision: string
  partial: boolean
}
export type Live = {
  preview: Preview
  result: Result
  data: Example
  skipped: { path: string; reason: string }[]
}
export type Progress = (message: string) => void
export const shaPattern = /^[0-9a-f]{40}$/
const namePattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/
export const fileLimit = 128
export const sourceLimit = 2 * 1024 * 1024
const batchSize = 4

export function parseRepository(input: string) {
  const match = /^(?:https:\/\/)?github\.com\/([^/]+\/[^/]+)\/?$/i.exec(input.trim())
  const name = match?.[1].replace(/\.git$/i, '')
  if (!name || !namePattern.test(name))
    throw new Error(
      'Enter a public GitHub URL like https://github.com/owner/repo without extra paths, credentials or query parameters.',
    )
  return name
}

export function parseShare(hash: string): Target {
  const params = new URLSearchParams(hash.slice('#share?'.length))
  const repo = params.get('repo') ?? '',
    sha = params.get('rev') ?? ''
  if ([...params].length !== 2 || !namePattern.test(repo) || !shaPattern.test(sha))
    throw new Error('Invalid share link. Enter a public GitHub repository URL instead.')
  return { repo, sha }
}
export function shareLink({ repo, commit }: Preview) {
  return location.origin + location.pathname + '#share?' + new URLSearchParams({ repo, rev: commit.sha })
}
export function sourceUrl(info: Preview, ref: Location) {
  const path = ref.path.split('/').map(encodeURIComponent).join('/')
  return (
    'https://github.com/' +
    info.repo +
    '/blob/' +
    info.commit.sha +
    '/' +
    path +
    (ref.line > 0 ? '#L' + ref.line : '')
  )
}

function checkedSha(value: string) {
  if (!shaPattern.test(value)) throw new Error('GitHub did not return a valid snapshot identifier.')
  return value
}
class RateLimit extends Error {}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed. Please try again.'
}

async function github<T>(
  repo: string,
  path: string,
  signal: AbortSignal,
): Promise<{ value: T; more: boolean }> {
  if (!namePattern.test(repo)) throw new Error('Invalid repository name.')
  let response: Response
  try {
    response = await fetch('https://api.github.com/repos/' + repo + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json' },
    })
  } catch {
    throw new Error(
      'GitHub could not be reached. Check your connection or use the current repository URL. Redirects are disabled.',
    )
  }
  checkQuota(response)
  const status = response.status
  if (status === 404 || status === 401)
    throw new Error('Repository or revision unavailable. It may be private, renamed or deleted.')
  if (status === 409) throw new Error('No commits available. The repository may be empty.')
  if (status === 422) throw new Error('GitHub could not resolve this revision or comparison.')
  if (!response.ok) throw new Error('GitHub returned ' + status + '. Please try again later.')
  return { value: await response.json(), more: /rel="next"/.test(response.headers.get('link') ?? '') }
}

function checkQuota(response: Response) {
  if (response.status !== 403 && response.status !== 429) return
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  const wait = Number(response.headers.get('retry-after'))
  const retry = wait
    ? 'Retry in ' + wait + ' seconds.'
    : reset
      ? 'Retry after ' + new Date(reset * 1000).toLocaleTimeString() + '.'
      : 'Please try again later.'
  throw new RateLimit('GitHub rate limit or access restriction. ' + retry)
}

const generated =
  /^(?:\.git|\.hg|\.svn|node_modules|target|dist|build|out|\.venv|venv|vendor|__pycache__|\.next|generated|coverage|\.gradle|\.idea|\.ssh|\.aws|\.gnupg|bower_components|\.cache|__generated__|deps|third_party|\.tox|\.nuxt|\.output|\.yarn|\.pnpm-store|\.mypy_cache|site-packages|\.terraform|\.kube|\.docker|\.config|\.secrets|\.credentials|obj|pods)$/i
const sensitive =
  /^(?:\.env(?:\..*)?|.*\.env|.*[._-](?:secrets?|credentials?|passwords?|tokens?)(?:[._-].*)?|.*\.tfstate(?:\..*)?|\.envrc|\.authinfo|\.htpasswd|\.npmrc|\.pypirc|\.netrc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519).*|(?:secrets?|credentials?|passwords?|tokens?|service.account)(?:[._-].*)?|.*\.(?:pem|key|p12|pfx|jks|der|keystore|crt))$/i
const binary =
  /\.(?:7z|rar|tar|zst|bmp|tiff?|avif|flac|avi|mkv|webm|o|a|whl|pyz|apk|zip|gz|tgz|xz|bz2|jar|class|war|exe|bin|dll|so|dylib|wasm|pyc|woff2?|ttf|eot|otf|png|jpe?g|gif|webp|ico|pdf|mp[34]|mov|wav|sqlite|db|map)$/i
export function excludedPath(path: string) {
  const parts = path.split('/')
  if (
    path.length > 512 ||
    parts.length > 40 ||
    /[:\\\x00-\x1f\x7f-\x9f]/.test(path) ||
    parts.some((p) => !p.trim() || p.trim() !== p || p === '.' || p === '..')
  )
    return 'Unsafe paths'
  if (parts.some((p) => sensitive.test(p))) return 'Sensitive filenames'
  if (
    parts.some(
      (p) =>
        generated.test(p) ||
        /^(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.g\.(cs|dart)$|\.pb\.go$|\.min\.(js|css)$|\.generated\./i.test(
          p,
        ),
    )
  )
    return 'Generated or vendor files'
  if (parts.some((p) => binary.test(p))) return 'Binary or map files'
  return ''
}

export async function branchPage(repo: string, page: number, signal: AbortSignal) {
  const { value, more } = await github<Branch[]>(repo, '/branches?per_page=100&page=' + page, signal)
  for (const branch of value) checkedSha(branch.commit.sha)
  return { branches: value, more }
}

export async function previewRepo(
  target: Target,
  signal: AbortSignal,
  progress: Progress,
): Promise<Preview> {
  const { repo, sha } = target
  progress('Checking public repository…')
  const { value: meta } = await github<{
    private: boolean
    full_name: string
    default_branch: string
    description: string | null
  }>(repo, '', signal)
  if (meta.private !== false || meta.full_name.toLowerCase() !== repo.toLowerCase())
    throw new Error('Only a verified public GitHub repository can be opened.')
  const warnings: string[] = []
  progress('Reading branches and languages…')
  const branchInfo = await branchPage(repo, 1, signal).catch((error) => {
    if (error instanceof RateLimit || signal.aborted) throw error
    warnings.push('Branch list unavailable. ' + message(error))
    return { branches: [] as Branch[], more: false }
  })
  const { branches, more } = branchInfo
  let branch =
    target.branch ??
    (sha
      ? (branches.find((b) => b.commit.sha === sha)?.name ?? 'Pinned ' + sha.slice(0, 8))
      : meta.default_branch)
  let revision = sha ?? branches.find((b) => b.name === branch)?.commit.sha
  if (!revision && !branch) throw new Error('This repository has no default branch.')
  progress('Pinning the commit and file tree…')
  // The git commit endpoint avoids fetching a diff before confirmation.
  if (!revision) {
    if (!branches.length && !warnings.length)
      throw new Error('This repository has no commits or branches.')
    const ref = await github<{ object: { sha: string } }>(
      repo,
      '/git/ref/heads/' + branch.split('/').map(encodeURIComponent).join('/'),
      signal,
    )
    revision = ref.value.object.sha
  }
  const commit = await gitCommit(repo, checkedSha(revision), signal)
  checkedSha(commit.sha)
  if (revision && commit.sha !== revision)
    throw new Error('GitHub returned a different revision. Please preview again.')
  if (branches.some((b) => b.name === branch && b.commit.sha !== commit.sha)) {
    warnings.push('The branch moved. Your snapshot remains pinned to the selected commit.')
    branch = 'Pinned ' + commit.sha.slice(0, 8)
  }
  if (!branches.some((b) => b.name === branch))
    branches.unshift({ name: branch, commit: { sha: commit.sha } })
  const treeSha = checkedSha(commit.commit.tree.sha)
  const { value: tree } = await github<{ sha: string; tree: Entry[]; truncated: boolean }>(
    repo,
    '/git/trees/' + treeSha + '?recursive=1',
    signal,
  )
  if (tree.sha !== treeSha || tree.truncated !== false)
    throw new Error('GitHub returned an incomplete tree. Try a smaller repository.')
  const exclusions: Record<string, number> = {}
  const eligible: Entry[] = []
  for (const item of tree.tree) {
    if (item.type === 'tree') continue
    const reason =
      item.type !== 'blob' || !['100644', '100755'].includes(item.mode)
        ? 'Links and submodules'
        : excludedPath(item.path) ||
          (!Number.isSafeInteger(item.size) || item.size < 0 || item.size > 65536
            ? 'Missing size or over 64 KiB'
            : '')
    if (reason) exclusions[reason] = (exclusions[reason] ?? 0) + 1
    else {
      checkedSha(item.sha)
      eligible.push(item)
    }
  }
  if (!eligible.length)
    throw new Error(
      'No eligible files in this snapshot. Only regular text files up to 64 KiB can be analyzed.',
    )
  const languages = await github<Record<string, number>>(repo, '/languages', signal)
    .then((r) => r.value)
    .catch((e) => {
      warnings.push('Language statistics unavailable. ' + message(e))
      return {}
    })
  return {
    repo,
    branch,
    defaultBranch: meta.default_branch,
    description: meta.description ?? '',
    branches,
    more,
    commit,
    eligible,
    exclusions,
    languages,
    warnings,
  }
}

async function gitCommit(repo: string, sha: string, signal: AbortSignal): Promise<Commit> {
  const { value } = await github<Commit['commit'] & { sha: string; parents: Commit['parents'] }>(
    repo,
    '/git/commits/' + sha,
    signal,
  )
  return {
    sha: value.sha,
    commit: { message: value.message, tree: value.tree, author: value.author },
    parents: value.parents,
  }
}

export function defaultFiles(files: Entry[]) {
  const rank = (path: string) =>
    /^(readme(\..*)?|package\.json|(docker-)?compose\.ya?ml|pom.xml)$/i.test(path)
      ? 0
      : /(^|\/)(src|lib|app|api)\//i.test(path) || /\.(java|[cm]?[jt]sx?|py)$/i.test(path)
        ? 1
        : 2
  let total = 0
  const selection = new Set<string>()
  for (const item of [...files].sort((a, b) => rank(a.path) - rank(b.path))) {
    if (selection.size >= fileLimit) break
    if (total + item.size <= sourceLimit) {
      selection.add(item.path)
      total += item.size
    }
  }
  return selection
}

export const secret =
  /-----BEGIN [ A-Z0-9]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}/
async function blobText(repo: string, entry: Entry, signal: AbortSignal) {
  const { value } = await github<{ encoding: string; content: string; sha: string; size: number }>(
    repo,
    '/git/blobs/' + entry.sha,
    signal,
  )
  if (
    value.encoding !== 'base64' ||
    value.sha !== entry.sha ||
    value.size !== entry.size ||
    value.content.length > 100000
  )
    throw new Error('Blob metadata mismatch')
  const bytes = Uint8Array.from(atob(value.content), (c) => c.charCodeAt(0))
  if (bytes.length !== entry.size || bytes.length > 65536) throw new Error('File size mismatch')
  return decodeText(bytes)
}

// A public raw URL saves a REST call per file. Verify Git's object ID against
// the commit tree before decoding. Never follow redirects or accept a host from the tree.
async function rawText(p: Preview, entry: Entry, signal: AbortSignal) {
  if (!namePattern.test(p.repo) || excludedPath(entry.path) || entry.size > 65536)
    throw new Error('Invalid file metadata')
  const url =
    'https://raw.githubusercontent.com/' +
    p.repo +
    '/' +
    checkedSha(p.commit.sha) +
    '/' +
    entry.path.split('/').map(encodeURIComponent).join('/')
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  })
  checkQuota(response)
  if (!response.ok || !response.body)
    throw new Error('Pinned file unavailable (' + response.status + ')')
  const header = new TextEncoder().encode('blob ' + entry.size + '\0')
  const object = new Uint8Array(header.length + entry.size)
  object.set(header)
  const reader = response.body.getReader()
  let offset = header.length
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (offset + value.length > object.length) {
      await reader.cancel()
      throw new Error('File exceeded its declared size')
    }
    object.set(value, offset)
    offset += value.length
  }
  if (offset !== object.length) throw new Error('File size mismatch')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', object))
  const sha = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  if (sha !== entry.sha) throw new Error('Content differs from the pinned tree')
  return decodeText(object.subarray(header.length))
}

function decodeText(bytes: Uint8Array) {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Not UTF-8 text')
  }
  if (
    /[\x00-\x08\x0b\x0e-\x1f]/.test(text) ||
    text.startsWith('version https://git-lfs.github.com/spec/')
  )
    throw new Error('Binary or Git LFS content')
  if (
    /(?:@generated\b|code generated\b.*do not edit|auto[- ]generated.*do not edit)/i.test(
      text.slice(0, 512),
    )
  )
    throw new Error('Generated content')
  if (secret.test(text)) throw new Error('Sensitive content marker')
  return text
}

export async function analyze(
  preview: Preview,
  paths: Set<string>,
  signal: AbortSignal,
  progress: Progress,
  previous?: Live,
): Promise<Live> {
  const chosen = preview.eligible.filter((f) => paths.has(f.path))
  if (
    !chosen.length ||
    chosen.length > fileLimit ||
    chosen.reduce((n, f) => n + f.size, 0) > sourceLimit
  )
    throw new Error('Choose 1–128 files totaling at most 2 MiB.')
  const cached =
    previous?.preview.repo === preview.repo && previous.preview.commit.sha === preview.commit.sha
      ? previous
      : undefined
  if (
    cached &&
    Object.keys(cached.data.files).length === chosen.length &&
    chosen.every((f) => Object.hasOwn(cached.data.files, f.path))
  ) {
    return cached.skipped.length === 0 && cached.preview === preview
      ? cached
      : { ...cached, preview, skipped: [] }
  }
  const files: { path: string; mode: string; text: string }[] = []
  const skipped: Live['skipped'] = []
  const useRaw = chosen.length > 12
  // Finish bounded read groups before indexing the complete selection once.
  const width = useRaw ? batchSize : 1
  const reads = new Map<string, Promise<string>>()
  for (let start = 0; start < chosen.length; start += width) {
    signal.throwIfAborted()
    const batch = chosen.slice(start, start + width)
    progress(
      'Reading files · ' + start + ' of ' + chosen.length + ' checked · ' + skipped.length + ' skipped',
    )
    const results = await Promise.allSettled(
      batch.map((entry) => {
        if (cached && Object.hasOwn(cached.data.files, entry.path))
          return Promise.resolve(cached.data.files[entry.path])
        const key = entry.sha + ':' + entry.size
        if (!reads.has(key))
          reads.set(
            key,
            useRaw ? rawText(preview, entry, signal) : blobText(preview.repo, entry, signal),
          )
        return reads.get(key)!
      }),
    )
    signal.throwIfAborted()
    let limited = false
    results.forEach((result, i) => {
      const { path, mode } = batch[i]
      if (result.status === 'fulfilled') files.push({ path, mode, text: result.value })
      else {
        skipped.push({ path, reason: message(result.reason) })
        if (result.reason instanceof RateLimit) limited = true
      }
    })
    if (limited) {
      for (const rest of chosen.slice(start + width))
        skipped.push({ path: rest.path, reason: 'Not fetched after rate limit' })
      break
    }
  }
  if (!files.length)
    throw new Error(
      'No selected files could be read. ' +
        (skipped.find((s) => s.reason.includes('rate limit')) ?? skipped[0]).reason,
    )
  const body = JSON.stringify({ repository: preview.repo, revision: preview.commit.sha, files })
  if (new Blob([body]).size > 4194304) throw new Error('Encoded JSON exceeds 4 MiB. Select fewer files.')
  progress('Analyzing ' + files.length + ' files together · ' + skipped.length + ' skipped…')
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  }).catch(() => {
    throw new Error('Local analysis failed. Check that Spring Boot is running, then try again.')
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The local API is unavailable. Start the Goal 3 backend.')
  const result = await response.json()
  if (!response.ok)
    throw new Error(result.message ?? 'Local analysis failed. Check the backend version.')
  if (!result.summary?.items) throw new Error('Restart BranchLens with the updated Goal 3.1 backend.')
  if (result.revision !== preview.commit.sha || result.repository !== preview.repo)
    throw new Error('Analysis snapshot mismatch.')
  const data: Example = {
    summary: result.summary,
    graph: result.graph,
    cycles: result.cycles,
    routes: result.routes,
    files: Object.fromEntries(files.map((f) => [f.path, f.text])),
  }
  return { preview, result, data, skipped }
}

export async function compare(repo: string, base: string, head: string, signal: AbortSignal) {
  const { value, more } = await github<Comparison>(
    repo,
    '/compare/' + checkedSha(base) + '...' + checkedSha(head),
    signal,
  )
  if (value.merge_base_commit) checkedSha(value.merge_base_commit.sha)
  for (const commit of value.commits) checkedSha(commit.sha)
  return { ...value, more }
}

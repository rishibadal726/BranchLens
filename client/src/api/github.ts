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
  if (input.length > 256 || /[\x00-\x1f\x7f]/.test(input)) throw new Error('Enter a valid GitHub URL.')
  const match = /^(?:https:\/\/)?github\.com\/([^/]+\/[^/]+)\/?$/i.exec(input.trim())
  const name = match?.[1].replace(/\.git$/i, '')
  if (!name || !namePattern.test(name))
    throw new Error(
      'Enter a public GitHub URL like https://github.com/owner/repo without extra paths, credentials or query parameters.',
    )
  return name
}

export function parseShare(hash: string): Target {
  if (!hash.startsWith('#share?') || hash.length > 320) throw new Error('Invalid share link.')
  const params = new URLSearchParams(hash.slice('#share?'.length))
  const repo = params.get('repo') ?? '',
    sha = params.get('rev') ?? ''
  if ([...params].length !== 2 || !namePattern.test(repo) || !shaPattern.test(sha))
    throw new Error('Invalid share link. Enter a public GitHub repository URL instead.')
  return { repo, sha }
}
export function shareLink({ repo, commit }: Preview) {
  return (
    location.origin + location.pathname + '#share?' + new URLSearchParams({ repo, rev: commit.sha })
  )
}
export function sourceUrl(info: Pick<Preview, 'repo' | 'commit'>, ref: Location) {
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
  if (typeof value !== 'string' || !shaPattern.test(value))
    throw new Error('GitHub did not return a valid snapshot identifier.')
  return value
}
class RateLimit extends Error {}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed. Please try again.'
}

function invalidMetadata(): never {
  throw new Error('GitHub returned incomplete or invalid metadata. Please preview again.')
}

function checkedBranch(value: string) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.length > 1024 ||
    value.includes('..') ||
    value.includes('@{') ||
    /[\x00-\x20\x7f~^:?*\\[\u202a-\u202e\u2066-\u2069]/.test(value) ||
    value.endsWith('.') ||
    value.split('/').some((s) => !s || s.startsWith('.') || s.endsWith('.lock'))
  )
    invalidMetadata()
  return value
}

// Bound decoded bytes even if the server compresses or omits Content-Length.
async function readJson(response: Response, limit: number) {
  const reader = response.body?.getReader()
  if (!reader) invalidMetadata()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let json = ''
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) {
        await reader.cancel()
        throw new Error(
          'GitHub returned more data than BranchLens can safely display. Try a smaller repository.',
        )
      }
      json += decoder.decode(value, { stream: true })
    }
    return JSON.parse(json + decoder.decode())
  } catch (error) {
    if (size > limit) throw error
    invalidMetadata()
  }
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
  const limit = path.startsWith('/git/trees/')
    ? 24 * 1024 * 1024
    : path.startsWith('/compare/') || (path.startsWith('/pulls/') && path.includes('/files?'))
      ? 8 * 1024 * 1024
      : path.startsWith('/git/blobs/')
        ? 128 * 1024
        : 1024 * 1024
  const value = await readJson(response, limit)
  if (!value || typeof value !== 'object') invalidMetadata()
  return { value, more: /rel="next"/.test(response.headers.get('link') ?? '') }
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
  /^(?:\.git|\.hg|\.svn|node_modules|target|dist|build|out|\.venv|venv|vendor|__pycache__|\.next|generated|coverage|\.gradle|\.idea|\.ssh|\.aws|\.gnupg|bower_components|\.cache|__generated__|deps|third_party|\.tox|\.nuxt|\.output|\.yarn|\.pnpm-store|\.mypy_cache|site-packages|\.terraform|\.kube|\.docker|\.config|\.secrets|\.credentials|obj|pods|\.pnpm|\.turbo|\.parcel-cache|\.pytest_cache|htmlcov|deriveddata|\.mvn-cache)$/i
const sensitive =
  /^(?:.*\.env\..*|\.env(?:\..*)?|.*\.env|.*[._-](?:secrets?|credentials?|passwords?|tokens?)(?:[._-].*)?|.*\.tfstate(?:\..*)?|\.envrc|\.authinfo|\.htpasswd|\.npmrc|\.pypirc|\.netrc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519).*|(?:secrets?|credentials?|passwords?|tokens?|service.account)(?:[._-].*)?|.*firebase-adminsdk.*\.json|.*service[-_]?account.*\.json|\.htaccess|\.yarnrc.*|.*\.(?:kdbx|gpg|p8|p7b|cer|mobileprovision|pem|key|p12|pfx|jks|der|keystore|crt))$/i
const binary =
  /\.(?:dmg|iso|parquet|npz|npy|pt|onnx|safetensors|7z|rar|tar|zst|bmp|tiff?|avif|flac|avi|mkv|webm|o|a|whl|pyz|apk|zip|gz|tgz|xz|bz2|jar|class|war|exe|bin|dll|so|dylib|wasm|pyc|woff2?|ttf|eot|otf|png|jpe?g|gif|webp|ico|pdf|mp[34]|mov|wav|sqlite|db|map)$/i
export function excludedPath(path: string) {
  if (
    typeof path !== 'string' ||
    path.length > 512 ||
    /%[0-9a-f]{2}|[\u202a-\u202e\u2066-\u2069]/i.test(path)
  )
    return 'Unsafe paths'
  const parts = path.split('/')
  if (
    parts.length > 40 ||
    /[:\\\x00-\x1f\x7f-\x9f]/.test(path) ||
    parts.some((p) => !p.trim() || p.trim() !== p || p.endsWith('.') || p === '__proto__')
  )
    return 'Unsafe paths'
  if (secret.test(path) || parts.some((p) => sensitive.test(p))) return 'Sensitive filenames'
  if (
    parts.some(
      (p) =>
        generated.test(p) ||
        /^(?:\.ds_store|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.(?:tsbuildinfo|bundle\.js)$|\.g\.(cs|dart)$|\.pb\.go$|\.min\.(js|css)$|\.generated\./i.test(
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
  if (!Array.isArray(value) || value.length > 100) invalidMetadata()
  for (const branch of value) {
    checkedBranch(branch?.name)
    checkedSha(branch?.commit?.sha)
  }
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
  if (
    meta.private !== false ||
    typeof meta.full_name !== 'string' ||
    meta.full_name.toLowerCase() !== repo.toLowerCase()
  )
    throw new Error('Only a verified public GitHub repository can be opened.')
  if (meta.description != null && typeof meta.description !== 'string') invalidMetadata()
  if (meta.default_branch != null) checkedBranch(meta.default_branch)
  if (target.branch) checkedBranch(target.branch)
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
  progress('Fetching the file list for this revision…')
  // The git commit endpoint avoids fetching a diff before confirmation.
  if (!revision) {
    if (!branches.length && !warnings.length)
      throw new Error('This repository has no commits or branches.')
    const ref = await github<{ object: { sha: string } }>(
      repo,
      '/git/ref/heads/' + branch.split('/').map(encodeURIComponent).join('/'),
      signal,
    )
    revision = checkedSha(ref.value.object?.sha)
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
  const { eligible, exclusions } = await readTree(repo, commit, signal)
  const languages = await github<Record<string, number>>(repo, '/languages', signal)
    .then(({ value }) => {
      if (
        Array.isArray(value) ||
        Object.values(value).some((size) => !Number.isSafeInteger(size) || size < 0)
      )
        invalidMetadata()
      return value
    })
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

async function readTree(repo: string, commit: Commit, signal: AbortSignal) {
  const treeSha = checkedSha(commit.commit.tree.sha)
  const { value: tree } = await github<{ sha: string; tree: Entry[]; truncated: boolean }>(
    repo,
    '/git/trees/' + treeSha + '?recursive=1',
    signal,
  )
  if (tree.sha !== treeSha || tree.truncated !== false)
    throw new Error('GitHub returned an incomplete tree. Try a smaller repository.')
  if (!Array.isArray(tree.tree) || tree.tree.length > 100000) invalidMetadata()
  const seen = new Set<string>()
  const exclusions: Record<string, number> = {}
  const eligible: Entry[] = []
  for (const item of tree.tree) {
    if (typeof item?.path !== 'string' || seen.has(item.path)) invalidMetadata()
    seen.add(item.path)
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
  return { eligible, exclusions }
}

// The workspace already verified the public repository. Only read new immutable objects.
export async function revisionPreview(
  current: Preview,
  sha: string,
  signal: AbortSignal,
): Promise<Preview> {
  if (sha === current.commit.sha) return current
  const commit = await gitCommit(current.repo, checkedSha(sha), signal)
  if (commit.sha !== sha) invalidMetadata()
  return {
    ...current,
    branch: 'Pinned ' + sha.slice(0, 8),
    commit,
    ...(await readTree(current.repo, commit, signal)),
  }
}

async function gitCommit(repo: string, sha: string, signal: AbortSignal): Promise<Commit> {
  const { value } = await github<Commit['commit'] & { sha: string; parents: Commit['parents'] }>(
    repo,
    '/git/commits/' + sha,
    signal,
  )
  if (
    typeof value.message !== 'string' ||
    (value.author?.date != null && typeof value.author.date !== 'string') ||
    !value.tree ||
    !Array.isArray(value.parents)
  )
    invalidMetadata()
  for (const parent of value.parents) checkedSha(parent?.sha)
  return {
    sha: value.sha,
    commit: { message: value.message, tree: value.tree, author: value.author },
    parents: value.parents,
  }
}

export function defaultFiles(files: Entry[]) {
  const rank = (path: string) =>
    /^(readme(\..*)?)$|(^|\/)(package\.json|(docker-)?compose\.ya?ml|Dockerfile|pom\.xml|go\.mod|Cargo\.toml|pyproject\.toml|requirements\.txt)$/i.test(
      path,
    )
      ? 0
      : /(^|\/)(src|lib|app|api)\//i.test(path) || /\.(java|[cm]?[jt]sx?|py|go|rs)$/i.test(path)
        ? 1
        : 2
  let total = 0
  const selection = new Set<string>()
  // Stable priority buckets avoid sorting the whole tree and re-ranking every comparison.
  const groups: Entry[][] = [[], [], []]
  for (const file of files) {
    // Rank only already-eligible entries. These exclusions are preferences, not security checks.
    if (
      file.size === 0 ||
      /(^|\/)(license|changelog|authors|contributing|code_of_conduct|notice|funding)(\.(txt|md|markdown|rst|ya?ml))?$/i.test(
        file.path,
      )
    )
      continue
    if (
      /(^|\/)\./.test(file.path) &&
      !/^(\.github\/workflows\/[^/]+\.ya?ml|(.+\/)?\.(dockerignore|gitmodules|gitlab-ci\.yml))$/i.test(
        file.path,
      )
    )
      continue
    groups[rank(file.path)].push(file)
  }
  for (const group of groups) {
    for (const item of group) {
      if (selection.size >= fileLimit) return selection
      if (total + item.size <= sourceLimit) {
        selection.add(item.path)
        total += item.size
      }
    }
  }
  return selection
}

export const secret =
  /AQ\.[\w-]{20,}|-----BEGIN [ A-Z0-9]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{35}|sk-(?:proj-|ant-)?[\w-]{24,}|xox[baprs]-[\w-]{12,}|bearer[ \t]+[\w.-]{16,}|[a-z]{2,12}:\/\/[^\s/:@]{1,80}:[^\s/@]{1,128}@|\b(?:[a-z0-9_-]{1,40}[_-])?(?:api[_-]?key|access[_-]?token|password|client[_-]?secret|private[_-]?key)\b["']?[ \t]{0,16}[:=][ \t]{0,16}["']?[\w+./=-]{8,}/i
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
    typeof value.content !== 'string' ||
    value.content.length > 100000
  )
    throw new Error('Blob metadata mismatch')
  const bytes = Uint8Array.from(atob(value.content), (c) => c.charCodeAt(0))
  if (bytes.length !== entry.size || bytes.length > 65536) throw new Error('File size mismatch')
  const header = new TextEncoder().encode('blob ' + entry.size + '\0')
  const object = new Uint8Array(header.length + bytes.length)
  object.set(header)
  object.set(bytes, header.length)
  return verifiedText(object, header.length, entry.sha)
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
  return verifiedText(object, header.length, entry.sha)
}

async function verifiedText(object: Uint8Array<ArrayBuffer>, offset: number, expected: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', object))
  const sha = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  if (sha !== expected) throw new Error('Content differs from the pinned tree')
  return decodeText(object.subarray(offset))
}

function decodeText(bytes: Uint8Array) {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Not UTF-8 text')
  }
  if (
    /[\x00-\x08\x0b\x0e-\x1f\x7f-\x9f]/.test(text) ||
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
  // Reuse only previously verified content with the same path, Git blob ID and size.
  const unchanged = new Map<string, string>()
  if (previous && previous.preview.repo === preview.repo) {
    const wanted = new Map(chosen.map((f) => [f.path, f]))
    for (const old of previous.preview.eligible) {
      const file = wanted.get(old.path)
      if (
        file &&
        old.sha === file.sha &&
        old.size === file.size &&
        Object.hasOwn(previous.data.files, old.path)
      )
        unchanged.set(old.path, previous.data.files[old.path])
    }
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
      'Preparing files · ' +
        start +
        ' of ' +
        chosen.length +
        ' checked · ' +
        skipped.length +
        ' skipped',
    )
    const results = await Promise.allSettled(
      batch.map((entry) => {
        if (unchanged.has(entry.path)) return Promise.resolve(unchanged.get(entry.path)!)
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
  if (new Blob([body]).size > 4194304)
    throw new Error('Encoded JSON exceeds 4 MiB. Select fewer files.')
  if (import.meta.env.VITE_HOSTED === 'true') {
    progress('Checking the analysis server… Waking it up can take about a minute.')
    const health = await fetch('/api/health', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    })
      .then((response) => response.ok && response.json())
      .catch(() => null)
    if (health?.status !== 'ok')
      throw new Error('The server is still starting or unavailable. Wait a moment and try again.')
  }
  progress('Analyzing ' + files.length + ' files together · ' + skipped.length + ' skipped…')
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(import.meta.env.VITE_HOSTED === 'true' ? 60000 : 16000),
    ]),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  }).catch(() => {
    throw new Error('The analysis server did not respond. Please try again in a moment.')
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Analysis is temporarily unavailable. Please try again later.')
  const result = await response.json()
  if (!response.ok)
    throw new Error(result.message ?? 'Analysis could not finish. Try a smaller selection.')
  if (!result.summary?.items)
    throw new Error('The analysis was incomplete. Refresh BranchLens and try again.')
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
  const count = (v: number) => Number.isSafeInteger(v) && v >= 0
  if (
    ![value.ahead_by, value.behind_by, value.total_commits].every(count) ||
    !Array.isArray(value.commits) ||
    value.commits.length > 250 ||
    (value.files != null && (!Array.isArray(value.files) || value.files.length > 300))
  )
    invalidMetadata()
  for (const c of [...value.commits, ...(value.merge_base_commit ? [value.merge_base_commit] : [])]) {
    checkedSha(c?.sha)
    if (
      typeof c.commit?.message !== 'string' ||
      !Array.isArray(c.parents) ||
      (c.commit.author?.date != null && typeof c.commit.author.date !== 'string')
    )
      invalidMetadata()
    for (const parent of c.parents) checkedSha(parent?.sha)
  }
  validateChanges(value.files ?? [])
  return { ...value, more }
}

function validateChanges(files: Change[]) {
  const count = (v: number) => Number.isSafeInteger(v) && v >= 0
  for (const file of files) {
    if (
      typeof file?.filename !== 'string' ||
      typeof file.status !== 'string' ||
      (file.previous_filename != null && typeof file.previous_filename !== 'string') ||
      (file.patch != null && typeof file.patch !== 'string') ||
      !count(file.additions) ||
      !count(file.deletions)
    )
      invalidMetadata()
  }
}

type Pull = {
  number: number
  title: string
  body: string | null
  state: string
  merged: boolean
  draft: boolean
  changed_files: number
  base: { sha: string }
  head: { sha: string }
}

function validNumber(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('Enter a positive pull request number.')
  return n
}

function titleOf(row: Pull) {
  if (typeof row?.title !== 'string') invalidMetadata()
  return {
    number: validNumber(row.number),
    title: secret.test(row.title) ? 'Title withheld' : row.title.slice(0, 256),
  }
}

export async function recentPulls(repo: string, signal: AbortSignal) {
  const { value } = await github<Pull[]>(repo, '/pulls?state=all&per_page=10', signal)
  if (!Array.isArray(value) || value.length > 10) invalidMetadata()
  return value.map(titleOf)
}

export async function pullRequest(repo: string, number: number, signal: AbortSignal) {
  const path = '/pulls/' + validNumber(number)
  const read = async () => {
    const { value: p } = await github<Pull>(repo, path, signal)
    if (
      p.number !== number ||
      !['open', 'closed'].includes(p.state) ||
      typeof p.merged !== 'boolean' ||
      (p.body != null && typeof p.body !== 'string') ||
      !Number.isSafeInteger(p.changed_files) ||
      p.changed_files < 0
    )
      invalidMetadata()
    return {
      ...titleOf(p),
      description: secret.test(p.body ?? '') ? 'Description withheld for privacy.' : p.body,
      status: p.merged ? 'Merged' : p.state === 'closed' ? 'Closed' : p.draft ? 'Draft' : 'Open',
      base: checkedSha(p.base?.sha),
      head: checkedSha(p.head?.sha),
      total: p.changed_files,
    }
  }
  const first = await read()
  const { value: files, more } = await github<Change[]>(repo, path + '/files?per_page=100', signal)
  if (!Array.isArray(files) || files.length > 100) invalidMetadata()
  validateChanges(files)
  // GitHub's PR file endpoint has no SHA parameter. Reject a moving target.
  const last = await read()
  if (first.base !== last.base || first.head !== last.head || first.total !== last.total)
    throw new Error('This pull request changed while loading. Please open it again.')
  return { ...last, files, partial: more || files.length !== last.total }
}

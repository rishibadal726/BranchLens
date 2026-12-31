import { useMemo, useEffect, useRef, useState } from 'react'
import {
  analyze,
  defaultFiles,
  message,
  previewRepo,
  sourceLimit,
  fileLimit,
  type Live,
  type Preview,
  type Target,
} from '../api/github'
import { Filter, Modal } from './Common'

export function PreviewDialog({
  target,
  close,
  open,
  shared = false,
  previous,
}: {
  target: Target
  close: () => void
  open: (session: Live) => void
  shared?: boolean
  previous?: Live
}) {
  const [consent, setConsent] = useState(!shared)
  const [preview, setPreview] = useState<Preview>()
  const [busy, progress] = useState('')
  const [error, setError] = useState('')
  const [selected, choose] = useState(new Set<string>())
  const [folder, setFolder] = useState('')
  const [filter, search] = useState('')
  const [limit, setLimit] = useState(200)
  const [attempt, retry] = useState(0)
  const job = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!consent) return
    const controller = new AbortController()
    job.current = controller
    const timer = setTimeout(async () => {
      setError('')
      try {
        const result =
          previous &&
          target.selection &&
          previous.preview.repo === target.repo &&
          previous.preview.commit.sha === target.sha
            ? previous.preview
            : await previewRepo(target, controller.signal, progress)
        if (!controller.signal.aborted) {
          setPreview(result)
          choose(target.selection ? new Set(target.selection) : defaultFiles(result.eligible))
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(message(e))
      } finally {
        if (!controller.signal.aborted) progress('')
      }
    }, 0)
    return () => {
      clearTimeout(timer)
      job.current?.abort()
    }
  }, [target, consent, attempt, previous])
  const entries = preview?.eligible ?? []
  const recommended = useMemo(() => defaultFiles(entries), [preview])
  const folders = useMemo(() => {
    const dirs = new Set<string>()
    const needle = filter.trim().toLowerCase()
    for (const { path } of entries) {
      for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) {
        const dir = path.slice(0, i + 1)
        if (dir.toLowerCase().includes(needle)) dirs.add(dir)
        if (dirs.size >= 201) return [...dirs]
      }
    }
    return [...dirs].sort()
  }, [preview, filter])
  const inside = useMemo(
    () => (folder ? entries.filter((e) => e.path.startsWith(folder)) : []),
    [preview, folder],
  )
  const complete = !!inside.length && inside.every((f) => selected.has(f.path))
  function toggleFolder() {
    const next = new Set(selected)
    for (const { path } of inside) {
      if (complete) next.delete(path)
      else next.add(path)
    }
    choose(next)
  }
  const matches = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return needle ? entries.filter((f) => f.path.toLowerCase().includes(needle)) : entries
  }, [preview, filter])
  const total = useMemo(
    () => entries.reduce((n, e) => n + (selected.has(e.path) ? e.size : 0), 0),
    [preview, selected],
  )
  const over = selected.size > fileLimit || total > sourceLimit
  const large = entries.length > fileLimit || entries.reduce((sum, e) => sum + e.size, 0) > sourceLimit
  async function submit() {
    if (!preview || busy || over || !selected.size) return
    const controller = new AbortController()
    job.current = controller
    setError('')
    try {
      const result = await analyze(preview, selected, controller.signal, progress, previous)
      if (!controller.signal.aborted) open(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      if (!controller.signal.aborted) progress('')
    }
  }
  return (
    <Modal
      title={shared && !consent ? 'Shared snapshot' : 'Repository preview'}
      close={close}
      footer={
        <>
          {preview && !busy && (
            <>
              <div role="status">
                {selected.size} / {fileLimit} files selected · {(total / 1024).toFixed(1)} /{' '}
                {sourceLimit / 1024} KiB
              </div>
              {over && (
                <div role="alert">
                  Selection exceeds the limit of 128 files or 2 MiB. Pick fewer files.
                </div>
              )}
            </>
          )}
          {error && preview && <div role="alert">Analysis could not finish. {error}</div>}
          <div className="dialog-options">
            <button onClick={close}>{busy ? 'Cancel' : 'Back'}</button>
            <a className="reference" href="#overview">
              Explore example
            </a>
            {preview && !busy && (
              <button className="primary" disabled={!selected.size || over} onClick={submit}>
                Analyze selection
              </button>
            )}
          </div>
        </>
      }
    >
      <h3>{target.repo}</h3>
      {!consent && (
        <>
          <p>
            Revision <code>{target.sha}</code>
          </p>
          <p>
            Check this public repository and commit on GitHub? You’ll choose files before any analysis.
          </p>
          <button className="primary" onClick={() => setConsent(true)}>
            Preview snapshot
          </button>
        </>
      )}
      {preview && !busy && (
        <>
          <p>
            {preview.branch} ·{' '}
            <a
              className="reference"
              href={'https://github.com/' + preview.repo + '/commit/' + preview.commit.sha}
              target="_blank"
              rel="noreferrer"
            >
              {preview.commit.sha.slice(0, 10)}
            </a>{' '}
            · {preview.eligible.length} eligible files
          </p>
          {!!preview.description && <p>{preview.description.slice(0, 200)}</p>}
          {preview.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          {!!Object.keys(preview.exclusions).length && (
            <details>
              <summary>Excluded entries</summary>
              {Object.entries(preview.exclusions).map(([key, n]) => (
                <p key={key}>
                  {key} · {n}
                </p>
              ))}
            </details>
          )}
          <p>
            {recommended.size} recommended ·{' '}
            {Object.values(preview.exclusions).reduce((a, b) => a + b, 0)} excluded ·{' '}
            {entries.length - selected.size} eligible files skipped
          </p>
          {large && (
            <p className="capacity">
              The full repository exceeds the limit of 128 files or 2 MiB. Review the suggested subset
              below.
            </p>
          )}
          <p>
            Confirm to send the selected source files to{' '}
            {import.meta.env.VITE_HOSTED === 'true' ? 'BranchLens' : 'your local server'} for analysis.
            Code never runs. Files over 64 KiB are excluded.
          </p>
          <details open={large || !!target.selection || !recommended.size}>
            <summary>Customize files ({selected.size} selected)</summary>
            <Filter
              label="Filter files or folders"
              value={filter}
              set={(value) => {
                search(value)
                setFolder('')
                setLimit(200)
              }}
            />
            {!!folders.length && (
              <div className="folder-actions">
                <select
                  aria-label="Choose a folder"
                  value={folder}
                  onChange={(event) => setFolder(event.target.value)}
                >
                  <option value="">Choose a folder</option>
                  {folders.slice(0, 200).map((dir) => (
                    <option value={dir} key={dir}>
                      {dir}
                    </option>
                  ))}
                </select>
                <button disabled={!folder} onClick={toggleFolder}>
                  {complete ? 'Deselect folder' : 'Select folder'}
                  {inside.length ? ' (' + inside.length + ')' : ''}
                </button>
              </div>
            )}
            {folders.length > 200 && (
              <small>Showing 200 folders. Search for a folder path to narrow the list.</small>
            )}
            <div className="selection-actions">
              <button onClick={() => choose(new Set(entries.map((f) => f.path)))}>Select all</button>
              <button onClick={() => choose(defaultFiles(matches))}>Pick recommended files</button>
              <button onClick={() => choose(new Set())}>Clear selection</button>
            </div>
            <div className="file-options">
              {matches.slice(0, limit).map((f) => (
                <label key={f.path}>
                  <input
                    type="checkbox"
                    checked={selected.has(f.path)}
                    onChange={() => {
                      const next = new Set(selected)
                      if (next.has(f.path)) next.delete(f.path)
                      else next.add(f.path)
                      choose(next)
                    }}
                  />
                  <span>{f.path}</span>
                  <small>{f.size < 1024 ? f.size + ' B' : (f.size / 1024).toFixed(1) + ' KiB'}</small>
                </label>
              ))}
              {!matches.length && <p>No matching file paths.</p>}
              {matches.length > limit && (
                <button className="reference" onClick={() => setLimit((n) => n + 200)}>
                  Show more · {limit} of {matches.length} matches
                </button>
              )}
            </div>
          </details>
        </>
      )}
      {busy && (
        <div role="status">
          <progress aria-label="Working" />
          <p>{busy}</p>
          <small>After a period of inactivity the server may need a minute to wake up.</small>
        </div>
      )}
      {error && !preview && (
        <>
          <p role="alert">
            {target.repo} was not fetched. {error}
          </p>
          <button className="primary" onClick={() => retry((n) => n + 1)}>
            Try again
          </button>
        </>
      )}
    </Modal>
  )
}

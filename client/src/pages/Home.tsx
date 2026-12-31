import { useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, CirclePlay, Database, CodeXml, Server } from 'lucide-react'
import { faGithub } from '@fortawesome/free-brands-svg-icons/faGithub'
import { BranchArt } from '../components/BranchArt'
import { Brand, Modal } from '../components/Common'
import { PreviewDialog } from '../components/Preview'
import { message, parseRepository, parseShare, type Live, type Target } from '../api/github'

export function Home({ open, share }: { open: (session: Live) => void; share?: string }) {
  const [help, setHelp] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')
  const [previewTarget, setTarget] = useState<Target>()
  const [pinned] = useState(() => {
    if (!share) return
    try {
      return parseShare(share)
    } catch (e) {
      return message(e)
    }
  })
  function preview(event: FormEvent) {
    event.preventDefault()
    try {
      setTarget({ repo: parseRepository(url) })
    } catch (e) {
      setError(message(e))
    }
  }
  const target = previewTarget ?? (typeof pinned === 'object' ? pinned : undefined)
  const warning = error || (typeof pinned === 'string' ? pinned : '')
  return (
    <div className="home">
      <header>
        <Brand />
        <nav aria-label="Main">
          <button onClick={() => setHelp(true)}>How it works</button>
          <a href="https://github.com/rishibadal726/BranchLens" rel="noreferrer" target="_blank">
            GitHub <ArrowUpRight />
          </a>
        </nav>
      </header>
      <main className="hero">
        <BranchArt />
        <div className="intro">
          <h1>
            See how your
            <br />
            code <em>connects.</em>
          </h1>
          <p>
            Map architecture, trace dependencies and compare branches to see what changes could affect.
          </p>
          <form onSubmit={preview} noValidate>
            <div className="url-box">
              <svg viewBox="0 0 512 512" aria-hidden="true">
                <path d={String(faGithub.icon[4])} />
              </svg>
              <input
                type="url"
                autoComplete="off"
                spellCheck="false"
                placeholder="github.com/owner/repo"
                aria-label="GitHub repository URL"
                aria-invalid={!!warning}
                aria-describedby={warning ? 'url-error' : undefined}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setError('')
                }}
              />
              <button className="primary">
                Preview <ArrowRight />
              </button>
            </div>
            {warning && (
              <p id="url-error" role="alert">
                {warning}
              </p>
            )}
          </form>
          <div className="preset">
            Try a public repo
            <button
              onClick={() => {
                setError('')
                setUrl('github.com/rishibadal726/BranchLens')
                setTarget({ repo: 'rishibadal726/BranchLens' })
              }}
            >
              rishibadal726/BranchLens <ArrowRight />
            </button>
          </div>
          <a className="example" href="#overview">
            <CirclePlay />
            Try the example — no sign-in
          </a>
          <div
            className="mini-map"
            role="img"
            aria-label="Storefront architecture example. The web service depends on the API, which depends on the database."
          >
            <span>
              <CodeXml /> web
            </span>
            <ArrowRight />
            <span>
              <Server /> api
            </span>
            <ArrowRight />
            <span>
              <Database /> db
            </span>
          </div>
        </div>
      </main>
      {target && (
        <PreviewDialog
          open={open}
          target={target}
          shared={!!pinned && !previewTarget}
          close={() => {
            setTarget(undefined)
            if (share) window.location.hash = 'home'
          }}
        />
      )}
      {help && (
        <Modal title="How it works" close={() => setHelp(false)}>
          <ol>
            <li>
              <strong>Choose a project.</strong> Enter a public GitHub repository or try the storefront
              example offline.
            </li>
            <li>
              <strong>Review your files.</strong> Eligible files are small text files that pass safety
              checks. We skip credentials, generated output, binaries and files over 64 KiB. Customize
              the selection before you confirm.
            </li>
            <li>
              <strong>Explore the map.</strong> BranchLens reads your selected source files without
              running them. Follow arrows to find related code, open the source and compare changes
              across branches.
            </li>
          </ol>
          <p>
            Every language gets a file map. BranchLens can trace selected references in Java,
            JavaScript, TypeScript, Python, Go and Rust. Dynamic connections and unselected files may be
            missing.
          </p>
          <a className="primary" href="#overview">
            Explore example <ArrowRight />
          </a>
        </Modal>
      )}
    </div>
  )
}

import { useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, CirclePlay } from 'lucide-react'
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
          <p>Explore the structure, dependencies, and branches of any public GitHub repository.</p>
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
          <a className="example" href="#overview">
            <CirclePlay />
            Explore example
          </a>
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
          <p>Preview a public GitHub URL or explore the bundled storefront offline.</p>
          <ol>
            <li>
              The browser reads public metadata and pins a commit. Choose all eligible files or a smaller
              selection.
            </li>
            <li>
              Confirm to send selected text to{' '}
              {import.meta.env.VITE_HOSTED === 'true' ? 'BranchLens on Render' : 'your local server'}.
              BranchLens analyzes the files in memory without running the code.
            </li>
            <li>Follow source references, trace potential impact and compare branches.</li>
          </ol>
          <a className="primary" href="#overview">
            Explore example <ArrowRight />
          </a>
        </Modal>
      )}
    </div>
  )
}

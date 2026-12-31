import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ChevronDown, GitBranch, Search, X } from 'lucide-react'

export function Brand() {
  return (
    <a href="#home" className="brand" aria-label="BranchLens home">
      <svg viewBox="0 0 46 42" aria-hidden="true" fill="currentColor">
        <path d="M7 7 23 25 39 7 M23 24 V34" fill="none" stroke="currentColor" strokeWidth="3.2" />
        <circle cx="7" cy="7" r="6.5" />
        <circle cx="39" cy="7" r="6.5" />
        <circle cx="23" cy="35" r="6.5" />
      </svg>
      BranchLens
    </a>
  )
}

export function Modal({
  title,
  close,
  children,
  footer,
}: {
  title: string
  close: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={footer ? 'framed' : undefined}
      aria-labelledby={id}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <button className="close" onClick={close} aria-label="Close dialog">
          <X />
        </button>
        <h2 id={id}>{title}</h2>
        {footer ? (
          <>
            <div className="dialog-body" tabIndex={0} role="region" aria-label={title}>
              {children}
            </div>
            <footer>{footer}</footer>
          </>
        ) : (
          children
        )}
      </div>
    </dialog>
  )
}

export function Filter({
  label,
  value,
  set,
}: {
  label: string
  value: string
  set: (v: string) => void
}) {
  return (
    <label className="filter">
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}

export function BranchSelect({
  label,
  names,
  value,
  set,
}: {
  label: string
  names: string[]
  value: string
  set: (v: string) => void
}) {
  return (
    <label className="branch-select">
      {label === 'Snapshot' ? <GitBranch aria-hidden="true" /> : <span>{label}:</span>}
      <select value={value} aria-label={label + ' branch'} onChange={(e) => set(e.target.value)}>
        {names.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </label>
  )
}

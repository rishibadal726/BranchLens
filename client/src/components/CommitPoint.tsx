import type { ReactNode } from 'react'

export function CommitPoint({
  x,
  y,
  label,
  select,
  children,
}: {
  x: number
  y: number
  label: string
  select: () => void
  children: ReactNode
}) {
  return (
    <g
      role="button"
      className="commit-point"
      tabIndex={0}
      aria-label={label}
      transform={'translate(' + x + ' ' + y + ')'}
      onClick={select}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          select()
        }
      }}
    >
      <title>{label}</title>
      <circle r={32} fill="transparent" />
      {children}
    </g>
  )
}

import type { ReactNode } from 'react'

/**
 * The app's button: accent fill (primary) or an outlined secondary for the
 * second choice beside a primary, both with a 44pt minimum touch target.
 * .btn / .btn.btn-secondary
 */
export function Button({ children, onClick, disabled, className, variant = 'primary' }: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  /** Extra class for layout hooks (e.g. width/position) — never for restyling .btn itself. */
  className?: string
  variant?: 'primary' | 'secondary'
}) {
  const classes = ['btn', variant === 'secondary' ? 'btn-secondary' : null, className].filter(Boolean).join(' ')
  return (
    <button
      type="button"
      className={classes}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

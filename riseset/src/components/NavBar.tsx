import { useEffect, useRef, type ReactNode } from 'react'

/** Top bar: a 72pt left action, a centred title, and a matching spacer. CSS class: .nav-bar */
export function NavBar({ left, title, focusTitle = false }: {
  left: ReactNode
  title?: string
  /** For a screen that opens by itself: moves focus to the title, so a screen reader says where it is. */
  focusTitle?: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focusTitle) heading.current?.focus() }, [focusTitle])
  return (
    <div className="nav-bar">
      <div className="nav-bar__side">{left}</div>
      {title ? <h1 ref={heading} tabIndex={focusTitle ? -1 : undefined} className="headline nav-bar__title">{title}</h1> : <span />}
      <div className="nav-bar__side" />
    </div>
  )
}

import { useEffect, useRef } from 'react'

/** A product's picture, name and brand at the top of an add screen. CSS class: .product-head */
export function ProductHead({ name, detail, focusName = false }: {
  name: string
  detail: string | null
  /** For a screen with no title: moves focus to the name, so a screen reader says what opened. */
  focusName?: boolean
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focusName) heading.current?.focus() }, [focusName])
  return (
    <div className="product-head">
      <span className="product-head__thumb" aria-hidden="true"><span /></span>
      <div>
        <h2 ref={heading} tabIndex={focusName ? -1 : undefined} className="title-2 product-head__name">{name}</h2>
        {detail && <p className="subheadline">{detail}</p>}
      </div>
    </div>
  )
}

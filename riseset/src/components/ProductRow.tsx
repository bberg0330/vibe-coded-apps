import type { PillTone } from '../lib/shelf'

type Props = {
  name: string
  brand?: string | null
  schedule: string
  tone: PillTone
  /** Makes the whole row a button that opens the product. */
  onSelect?: () => void
  /** The button's id, so focus can come back to it. */
  id?: string
}

/**
 * A product on the shelf (Figma "Product Row"): 44pt thumbnail, name and brand,
 * and a pill saying when Riseset schedules it. CSS class: .product-row
 */
export function ProductRow({ name, brand, schedule, tone, onSelect, id }: Props) {
  const content = (
    <>
      <span className="product-row__thumb" aria-hidden="true"><span /></span>
      <span className="product-row__text">
        <span className="product-row__name">{name}</span>
        {brand && <span className="product-row__brand">{brand}</span>}
      </span>
      <span className={`pill pill--${tone}`}>{schedule}</span>
    </>
  )
  if (!onSelect) return <li className="product-row">{content}</li>
  return (
    <li>
      <button type="button" id={id} className="product-row" aria-haspopup="dialog" aria-label={[name, brand, schedule].filter(Boolean).join(', ')} onClick={onSelect}>
        {content}
      </button>
    </li>
  )
}

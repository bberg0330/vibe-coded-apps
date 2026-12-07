import type { PillTone } from '../lib/shelf'

/**
 * A product on the shelf (Figma "Product Row"): 44pt thumbnail, name and brand,
 * and a pill saying when Riseset schedules it. CSS class: .product-row
 */
export function ProductRow({ name, brand, schedule, tone }: { name: string; brand?: string | null; schedule: string; tone: PillTone }) {
  return (
    <li className="product-row">
      <span className="product-row__thumb" aria-hidden="true"><span /></span>
      <span className="product-row__text">
        <span className="product-row__name">{name}</span>
        {brand && <span className="product-row__brand">{brand}</span>}
      </span>
      <span className={`pill pill--${tone}`}>{schedule}</span>
    </li>
  )
}

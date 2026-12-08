import type { NightWhen } from '../lib/week'

/**
 * One night in the week plan (Figma "Night Row"), a 64pt row that opens that
 * night. The left bar shows the night type (amber active, teal recovery) and
 * the title spells it out, so colour never carries it alone. Tonight gets a
 * soft accent fill; past nights step back; a ✓ marks a past active night that
 * was used. CSS class: .night-row
 */
export function NightRow({
  title,
  products,
  kind,
  when,
  used = false,
  onOpen,
}: {
  title: string
  products: string
  kind: 'active' | 'recovery'
  when: NightWhen
  used?: boolean
  onOpen: () => void
}) {
  return (
    <li className={`night-row night-row--${kind} night-row--${when}`}>
      <button type="button" className="night-row__button" onClick={onOpen} aria-current={when === 'tonight' ? 'date' : undefined}>
        <span className="night-row__bar" aria-hidden="true" />
        <span className="night-row__text">
          <span className="night-row__title">{title}</span>
          <span className="night-row__products">{products}</span>
        </span>
        {used && <span className="night-row__used" role="img" aria-label="Used">✓</span>}
        <span className="night-row__chevron" aria-hidden="true">›</span>
      </button>
    </li>
  )
}

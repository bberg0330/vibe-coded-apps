/** A product's picture, name and brand at the top of an add screen. CSS class: .product-head */
export function ProductHead({ name, detail }: { name: string; detail: string | null }) {
  return (
    <div className="product-head">
      <span className="product-head__thumb" aria-hidden="true"><span /></span>
      <div>
        <h2 className="title-2">{name}</h2>
        {detail && <p className="subheadline">{detail}</p>}
      </div>
    </div>
  )
}

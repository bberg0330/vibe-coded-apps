import { useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { ProductRow } from '../components/ProductRow'
import { schedules, sections, type ShelfRow } from '../lib/shelf'

type Filter = 'all' | 'morning' | 'night' | 'addon'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'morning', label: 'Morning' },
  { value: 'night', label: 'Night' },
  { value: 'addon', label: 'Add-ons' },
]

/** The user's products, grouped by step (Figma "Shelf — Your products" and "Shelf — Empty"). */
export function Shelf({ shelf, pregnant, now, onAdd }: { shelf: ShelfRow[]; pregnant: boolean; now?: Date; onAdd: () => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [today] = useState(() => now ?? new Date())
  const when = useMemo(() => schedules(shelf, pregnant, today), [shelf, pregnant, today])
  const inUse = shelf.filter((i) => i.inUse)

  if (!inUse.length) {
    return (
      <main className="screen shelf">
        <h1 className="large-title">Shelf</h1>
        <div className="stack stack--center empty-state">
          <svg width="160" height="96" viewBox="0 0 160 96" aria-hidden="true" className="empty-state__art">
            <rect x="0" y="84" width="160" height="6" rx="3" className="art-shelf" />
            <rect x="30.75" y="28.75" width="24.5" height="54.5" rx="6" className="art-bottle art-bottle--accent" />
            <rect x="66.75" y="12.75" width="24.5" height="70.5" rx="6" className="art-bottle art-bottle--active" />
            <rect x="102.75" y="40.75" width="24.5" height="42.5" rx="6" className="art-bottle art-bottle--sunken" />
          </svg>
          <h2 className="title-2">Start with what you own</h2>
          <p className="callout secondary">
            Add the products already on your bathroom shelf. Riseset builds your week around them and tells you if anything clashes.
          </p>
          <Button onClick={onAdd}>Add your first product</Button>
        </div>
      </main>
    )
  }

  const shown = (i: ShelfRow) => {
    const f = when.get(i.id)?.filter
    return filter === 'all' || f === filter || (f === 'both' && (filter === 'morning' || filter === 'night'))
  }
  const groups = sections(shelf)
    .map((s) => ({ ...s, items: s.items.filter(shown) }))
    .filter((s) => s.items.length)

  return (
    <main className="screen shelf">
      <header className="shelf__header">
        <div className="shelf__titles">
          <h1 className="large-title">Shelf</h1>
          <p className="subheadline">
            {inUse.length === 1 ? '1 product' : `${inUse.length} products`}. Your week is built from these.
          </p>
        </div>
        <button type="button" className="fab" aria-label="Add a product" onClick={onAdd}>+</button>
      </header>
      <div className="segmented" role="radiogroup" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={filter === f.value}
            className={`segmented__item${filter === f.value ? ' segmented__item--selected' : ''}`}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {groups.map((g) => (
        <section key={g.title} className="list-section" aria-label={g.title}>
          <h2 className="footnote secondary list-section__title">{g.title}</h2>
          <ul className="list">
            {g.items.map((i) => {
              const s = when.get(i.id)!
              return <ProductRow key={i.id} name={i.name} brand={i.brand} schedule={s.label} tone={s.tone} />
            })}
          </ul>
        </section>
      ))}
      {!groups.length && <p className="footnote secondary">Nothing here yet.</p>}
    </main>
  )
}

import { SendFeedback } from '../components/SendFeedback'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '../components/Button'
import { ProductRow } from '../components/ProductRow'
import { ProductSheet } from '../components/ProductSheet'
import { changeProduct, savedShelf, type ShelfChange } from '../lib/saveShelf'
import { sameKindScheduled, schedules, sections, sheetState, usageInWeek, type PlanContext, type ShelfRow } from '../lib/shelf'
import { AlreadyHave } from './AlreadyHave'

type Filter = 'all' | 'morning' | 'night' | 'addon'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'morning', label: 'Morning' },
  { value: 'night', label: 'Night' },
  { value: 'addon', label: 'Add-ons' },
]

const rowId = (id: string) => `shelf-${id}`

type Props = {
  shelf: ShelfRow[]
  plan: PlanContext
  onAdd: () => void
  /** Called with the new shelf once a change is saved. */
  onChanged: (shelf: ShelfRow[]) => void
  /** The tab bar; hidden while choosing how to use two products. */
  tabs?: ReactNode
}

/** The user's products, grouped by step (Figma "Shelf — With Retired" and "Shelf — Empty"); tap one to change it. */
export function Shelf({ shelf, plan, onAdd, onChanged, tabs }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  /** The product going back into the week, and the ones of its kind already there. */
  const [choosing, setChoosing] = useState<{ item: ShelfRow; change: ShelfChange; owned: ShelfRow[] } | null>(null)
  const [saving, setSaving] = useState(false)
  /** Set once a save fails: the products those tries meant to retire. */
  const [tried, setTried] = useState<string[] | null>(null)
  const failed = tried !== null
  const saves = useRef(0)
  const schedule = useMemo(() => schedules(shelf, plan), [shelf, plan])
  const inUse = shelf.filter((i) => i.inUse)
  const open = shelf.find((i) => i.id === openId)

  // Saving can move a row to another group, and the choice screen replaces the list: put focus back on the row.
  const title = useRef<HTMLHeadingElement>(null)
  const [returnTo, setReturnTo] = useState<string | null>(null)
  useEffect(() => {
    if (returnTo === null) return
    ;(document.getElementById(rowId(returnTo)) ?? title.current)?.focus()
    setReturnTo(null)
  }, [returnTo])

  function leave(id: string) {
    setOpenId(null)
    setChoosing(null)
    setTried(null)
    setReturnTo(id)
  }

  /** Leaves without saving. A failed try may have been saved with its answer lost, so show what the server has. */
  function cancel(id: string) {
    const last = saves.current
    if (failed) savedShelf().then((now) => { if (saves.current === last) onChanged(now) }, () => {})
    leave(id)
  }

  async function save(item: ShelfRow, change: ShelfChange) {
    saves.current++
    setSaving(true)
    try {
      onChanged(await changeProduct(tried ? await savedShelf() : shelf, item.id, change, plan.changesOn, tried ?? []))
      leave(item.id)
    } catch {
      setTried([...(tried ?? []), ...(change.retire ?? [])])
    } finally {
      setSaving(false)
    }
  }

  /** Puts a product in the week, asking how first if one of its kind is already there. */
  function use(item: ShelfRow) {
    const usage = item.inUse ? 'auto' : usageInWeek(shelf, item, plan)
    const change: ShelfChange = { inUse: true, usage }
    const owned = sameKindScheduled(shelf, { ...item, usage }, plan)
    if (!owned.length) { void save(item, change); return }
    setOpenId(null)
    setTried(null)
    setChoosing({ item, change, owned })
  }

  if (choosing) {
    const { item, change, owned } = choosing
    return (
      <AlreadyHave
        fromShelf
        product={{ ...item, usage: change.usage ?? item.usage }}
        existing={item}
        owned={owned}
        shelf={shelf}
        plan={plan}
        saving={saving}
        failed={failed}
        onSave={(choice) => void save(item, { ...change, ...choice })}
        onCancel={() => cancel(item.id)}
      />
    )
  }

  if (!shelf.length) {
    return (
      <div className="tabbed__page">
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
      {tabs}
      </div>
    )
  }

  const shown = (i: ShelfRow) => filter === 'all' || !!schedule.get(i.id)?.filters.includes(filter)
  const groups = sections(shelf)
    .map((s) => ({ ...s, items: s.items.filter(shown) }))
    .filter((s) => s.items.length)

  return (
    <div className="tabbed__page">
    <main className="screen shelf">
      <header className="shelf__header">
        <div className="shelf__titles">
          <h1 ref={title} tabIndex={-1} className="large-title">Shelf</h1>
          <p className="subheadline">
            {inUse.length === 1 ? '1 product. Tap it' : `${inUse.length} products. Tap one`} to change it.
          </p>
        </div>
        <button type="button" className="fab" aria-label="Add a product" onClick={onAdd}>+</button>
      </header>
      <div className="segmented" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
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
              const when = schedule.get(i.id)!
              return <ProductRow key={i.id} id={rowId(i.id)} onSelect={() => { setTried(null); setOpenId(i.id) }} name={i.name} brand={i.brand} schedule={when.label} tone={when.tone} />
            })}
          </ul>
        </section>
      ))}
      {!groups.length && <p className="footnote secondary">Nothing here yet.</p>}
      <SendFeedback screen="shelf" />
    </main>
    {tabs}
    {open && (
      <ProductSheet
        name={open.name}
        brand={open.brand}
        schedule={schedule.get(open.id)!.label}
        state={sheetState(shelf, open, plan)}
        saving={saving}
        failed={failed}
        onUse={() => use(open)}
        onRetire={() => void save(open, { inUse: false })}
        onClose={() => cancel(open.id)}
      />
    )}
    </div>
  )
}

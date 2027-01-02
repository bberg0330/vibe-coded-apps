import { useEffect, useState, type ReactNode } from 'react'
import { isNightActive, plannedActive, type ActiveClass, type Step, type Usage } from '../engine/week'
import { Button } from '../components/Button'
import { DayChip } from '../components/DayChip'
import { QuizOption } from '../components/QuizOption'
import { api } from '../lib/api'
import {
  ACTIVE_LABEL,
  ACTIVE_OPTIONS,
  activeHint,
  fitsYourWeek,
  sameKindScheduled,
  STEP_OPTIONS,
  USAGE_OPTIONS,
  withItem,
  withRetired,
  type PlanContext,
  type Product,
  type ShelfRow,
} from '../lib/shelf'
import { changeProduct, savedShelf, stillInUse } from '../lib/saveShelf'
import { AlreadyHave, type NewProduct } from './AlreadyHave'

export const SEARCH_DELAY_MS = 250

type View = { kind: 'search' } | { kind: 'confirm'; product: Product } | { kind: 'byName' }
  | { kind: 'alreadyHave'; body: AddBody; product: NewProduct; owned: ShelfRow[] }
  | { kind: 'fits'; added: ShelfRow; before: ShelfRow[]; after: ShelfRow[] }

/** What `POST /api/shelf` takes. */
type AddBody = ({ productId: string } | { custom: Custom }) & { usage?: Usage; retire?: string[] }

type Props = {
  shelf: ShelfRow[]
  plan: PlanContext
  /** Called with the new shelf as soon as the product is saved. */
  onAdded: (shelf: ShelfRow[]) => void
  /** Leave the flow (cancel, or done after adding). */
  onClose: () => void
}

/** Add a product by search or by name (Figma "Add product — …" screens). */
export function AddProduct({ shelf, plan, onAdded, onClose }: Props) {
  const [view, setView] = useState<View>({ kind: 'search' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Set once a save fails: the products those tries meant to retire. */
  const [tried, setTried] = useState<string[] | null>(null)

  /** This product's retired entry, which comes back instead of being added twice. */
  const retiredEntry = (body: AddBody) => ('productId' in body ? shelf.find((i) => !i.inUse && i.productId === body.productId) : undefined)

  /** Asks how to use the products together if one of this kind is already scheduled; otherwise adds it. */
  function add(body: AddBody, product: NewProduct) {
    setError(null)
    const owned = sameKindScheduled(shelf, product, plan)
    if (owned.length) setView({ kind: 'alreadyHave', body, product, owned })
    else void save(body, product)
  }

  /** Shows the new shelf, with the product that was added. */
  function finish(after: ShelfRow[], id: string) {
    onAdded(after)
    const item = after.find((i) => i.id === id)
    // Only a night active moves the week around; anything else goes straight back.
    if (item && isNightActive(item) && fitsYourWeek(shelf, after, id, plan).scheduled) setView({ kind: 'fits', added: item, before: shelf, after })
    else onClose()
  }

  /**
   * Saves the product. Before a second try, checks what the first one did: its
   * answer may have been lost after it saved, or another device may have retired
   * a product since.
   */
  async function save(body: AddBody, product: NewProduct) {
    setSaving(true)
    setError(null)
    try {
      const now = tried ? await savedShelf() : shelf
      const addedBefore = (i: ShelfRow) => i.inUse && i.name === product.name && i.activeClass === product.activeClass && !shelf.some((s) => s.id === i.id)
      const entry = retiredEntry(body) ?? now.find(addedBefore)
      if (entry) {
        const change = { inUse: true, usage: body.usage ?? product.usage, ...(body.retire && { retire: body.retire }) }
        finish(await changeProduct(now, entry.id, change, plan.changesOn, tried ?? []), entry.id)
        return
      }
      const retire = body.retire && stillInUse(body.retire, now)
      const { item } = await api<{ item?: ShelfRow }>('shelf', { method: 'POST', body: { ...body, ...(retire && { retire }) } })
      if (!item || typeof item.id !== 'string') throw new Error('We couldn’t add it. Try again in a moment.')
      finish(withItem(withRetired(now, retire ?? [], item.startedOn ?? plan.changesOn), item), item.id)
    } catch (e) {
      setTried([...(tried ?? []), ...(body.retire ?? [])])
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  /** A failed try may have been saved with its answer lost, so leaving it shows what the server has. */
  const catchUp = () => { if (tried) savedShelf().then(onAdded, () => {}) }

  const back = () => { catchUp(); setError(null); setTried(null); setView({ kind: 'search' }) }

  switch (view.kind) {
    case 'search':
      return <Search shelf={shelf} onCancel={onClose} onPick={(product) => setView({ kind: 'confirm', product })} onByName={() => setView({ kind: 'byName' })} />
    case 'confirm':
      return <Confirm product={view.product} saving={saving} error={error} onBack={back} onAdd={(usage) => add({ productId: view.product.id, usage }, { ...view.product, usage })} />
    case 'byName':
      return <ByName saving={saving} error={error} onBack={back} onAdd={(custom) => add({ custom }, { ...custom, brand: custom.brand ?? null, usage: 'auto' })} />
    case 'alreadyHave':
      return (
        <AlreadyHave
          product={view.product}
          existing={retiredEntry(view.body)}
          owned={view.owned}
          shelf={shelf}
          plan={plan}
          saving={saving}
          failed={error !== null}
          onSave={(choice) => void save({ ...view.body, ...choice }, view.product)}
          onCancel={() => { catchUp(); onClose() }}
        />
      )
    case 'fits':
      return <Fits {...fitsYourWeek(view.before, view.after, view.added.id, plan)} onDone={onClose} />
  }
}

/** Top bar: a 72pt left action, a centred title, and a matching spacer. */
function NavBar({ left, title }: { left: ReactNode; title?: string }) {
  return (
    <div className="nav-bar">
      <div className="nav-bar__side">{left}</div>
      {title ? <h1 className="headline nav-bar__title">{title}</h1> : <span />}
      <div className="nav-bar__side" />
    </div>
  )
}

/** Debounced catalogue search; products already on the shelf can't be added twice. */
function Search({ shelf, onCancel, onPick, onByName }: { shelf: ShelfRow[]; onCancel: () => void; onPick: (p: Product) => void; onByName: () => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ query: string; products: Product[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const q = query.trim()

  useEffect(() => {
    if (q.length < 2) { setResults(null); return }
    let cancelled = false
    const id = setTimeout(() => {
      api<{ products: Product[] }>(`products?q=${encodeURIComponent(q)}`)
        .then((r) => { if (!cancelled) { setResults({ query: q, products: Array.isArray(r?.products) ? r.products : [] }); setError(null) } })
        .catch((e: Error) => { if (!cancelled) { setResults({ query: q, products: [] }); setError(e.message) } })
    }, SEARCH_DELAY_MS)
    return () => { cancelled = true; clearTimeout(id) }
  }, [q])

  const owned = new Set(shelf.filter((i) => i.inUse && i.productId).map((i) => i.productId))
  const current = results && results.query === q ? results : null

  return (
    <main className="screen screen--nav">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onCancel}>Cancel</button>} title="Add product" />
      <label className="search-field">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <circle cx="7.5" cy="7.5" r="5.75" stroke="currentColor" strokeWidth="1.5" />
          <path d="M12 12l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input type="search" aria-label="Search products" placeholder="Search by name or brand" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {error && <p role="alert" className="field-error">{error}</p>}
      {q.length >= 2 && (
        <section className="list-section" aria-label="Results" aria-busy={!current}>
          <h2 className="footnote secondary list-section__title">{current ? `Results for “${q}”` : 'Searching…'}</h2>
          {current && !error && (current.products.length ? (
            <ul className="list">
              {current.products.map((p) => (
                <li key={p.id}>
                  {owned.has(p.id) ? (
                    <div className="list-row">
                      <span className="list-row__text"><span>{p.name}</span><span className="footnote secondary">{p.brand}</span></span>
                      <span className="subheadline">On your shelf</span>
                    </div>
                  ) : (
                    <button type="button" className="list-row" onClick={() => onPick(p)} aria-label={`Add ${p.name} by ${p.brand}`}>
                      <span className="list-row__text"><span>{p.name}</span><span className="footnote secondary">{p.brand}</span></span>
                      <span className="subheadline list-row__action">Add</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="footnote secondary">No matches in our list yet.</p>)}
        </section>
      )}
      <ul className="list">
        <li>
          <button type="button" className="list-row" onClick={onByName}>
            <span className="list-row__text"><span>Can’t find it?</span><span className="footnote secondary">Add it by name and we’ll ask about the ingredients</span></span>
            <span className="subheadline secondary" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
    </main>
  )
}

/** A catalogue product's key ingredients and when to use it. */
function Confirm({ product, saving, error, onBack, onAdd }: { product: Product; saving: boolean; error: string | null; onBack: () => void; onAdd: (u: Usage) => void }) {
  const [usage, setUsage] = useState<Usage>(product.defaultUsage)
  const hint = activeHint(plannedActive(product))
  return (
    <main className="screen screen--nav">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onBack} disabled={saving}>Back</button>} />
      <div className="product-head">
        <span className="product-head__thumb" aria-hidden="true"><span /></span>
        <div>
          <h2 className="title-2">{product.name}</h2>
          <p className="subheadline">{product.brand}</p>
        </div>
      </div>
      {(product.activeClass || product.keyIngredients.length > 0) && (
        <section className="stack stack--tight">
          <h3 className="headline">What’s in it that matters</h3>
          <ul className="chips">
            {product.activeClass && <li className="chip chip--active">{ACTIVE_LABEL[product.activeClass]} · active</li>}
            {product.keyIngredients.map((k) => <li key={k} className="chip">{k}</li>)}
          </ul>
          {hint && <p className="footnote secondary">{hint}</p>}
        </section>
      )}
      <section className="options" role="radiogroup" aria-label="When should you use it?">
        <h3 className="headline">When should you use it?</h3>
        {USAGE_OPTIONS.map((o) => <QuizOption key={o.value} label={o.label} selected={usage === o.value} onSelect={() => setUsage(o.value)} />)}
      </section>
      <div className="footer footer--sticky">
        {error && <p role="alert" className="field-error">{error}</p>}
        <Button disabled={saving} onClick={() => onAdd(usage)}>{saving ? 'Adding…' : 'Add to shelf'}</Button>
      </div>
    </main>
  )
}

type Custom = { name: string; brand?: string; step: Step; activeClass: ActiveClass | null }

/** Add a product that isn't in the catalogue (Figma "Add product — By name"). */
function ByName({ saving, error, onBack, onAdd }: { saving: boolean; error: string | null; onBack: () => void; onAdd: (c: Custom) => void }) {
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [step, setStep] = useState<Step | null>(null)
  const [active, setActive] = useState<ActiveClass | null>(null)
  const ready = name.trim().length > 0 && step !== null && !saving
  return (
    <main className="screen screen--nav">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onBack} disabled={saving}>Back</button>} title="Add by name" />
      <section className="stack">
        <h2 className="headline">What is it called?</h2>
        <label className="field">
          <span className="footnote secondary">Name</span>
          <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="footnote secondary">Brand (optional)</span>
          <input className="input" value={brand} maxLength={80} placeholder="e.g. CeraVe" onChange={(e) => setBrand(e.target.value)} />
        </label>
      </section>
      <section className="options" role="radiogroup" aria-label="Which step is it?">
        <h2 className="headline">Which step is it?</h2>
        {STEP_OPTIONS.map((o) => <QuizOption key={o.value} label={o.label} selected={step === o.value} onSelect={() => setStep(o.value)} />)}
      </section>
      <section className="options" role="radiogroup" aria-label="Does it contain any of these?">
        <h2 className="headline">Does it contain any of these?</h2>
        <p className="footnote secondary">Check the ingredients list. Riseset uses this to keep strong actives apart.</p>
        {ACTIVE_OPTIONS.map((o) => <QuizOption key={o.label} label={o.label} selected={active === o.value} onSelect={() => setActive(o.value)} />)}
      </section>
      <div className="footer footer--sticky">
        {error && <p role="alert" className="field-error">{error}</p>}
        <Button
          disabled={!ready}
          onClick={() => onAdd({ name: name.trim(), ...(brand.trim() ? { brand: brand.trim() } : {}), step: step!, activeClass: active })}
        >
          {saving ? 'Adding…' : 'Add to shelf'}
        </Button>
      </div>
    </main>
  )
}

/** "Added to your shelf": where a new night active lands in the week. */
function Fits({ days, activeNights, keptApartFrom, othersMoved, weeksAhead, onDone }: ReturnType<typeof fitsYourWeek> & { onDone: () => void }) {
  const starts = weeksAhead === 0 ? 'Here’s where it fits.' : weeksAhead === 1 ? 'It starts next week.' : `It starts in ${weeksAhead} weeks.`
  return (
    <main className="screen screen--nav">
      <NavBar left={null} />
      <div className="stack stack--tight fits__header">
        <h1 className="large-title">Added to your shelf</h1>
        <p className="callout secondary">{starts} {othersMoved ? 'Your other active nights moved to make room.' : 'Nothing else changes.'}</p>
      </div>
      <ul className="week-strip" aria-label={weeksAhead === 0 ? 'This week' : 'The week it starts'}>
        {days.map((d) => <DayChip key={d.day} {...d} />)}
      </ul>
      <section className="list-section" aria-label="Your active nights">
        <h2 className="footnote secondary list-section__title">Your active nights</h2>
        <ul className="list">
          {activeNights.map((n) => (
            <li key={n.day} className="list-row">
              <span className="list-row__text"><span>{n.day} · {n.name}</span><span className="footnote secondary">{n.change === 'new' ? 'New' : n.change === 'moved' ? 'Moved' : 'Unchanged'}</span></span>
            </li>
          ))}
        </ul>
      </section>
      {keptApartFrom && (
        <div className="note">
          <p className="headline note__title">Kept apart from your {keptApartFrom.name}</p>
          <p className="subheadline note__body">Two strong actives on the same night can irritate. We put them on different nights, with a recovery night after each.</p>
        </div>
      )}
      <div className="footer footer--sticky"><Button onClick={onDone}>Looks good</Button></div>
    </main>
  )
}

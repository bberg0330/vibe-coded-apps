import { useEffect, useState } from 'react'
import { isNightActive, plannedActive, type ActiveClass, type Step, type Usage } from '../engine/week'
import { Button } from '../components/Button'
import { DayChip } from '../components/DayChip'
import { NavBar } from '../components/NavBar'
import { ProductHead } from '../components/ProductHead'
import { QuizOption } from '../components/QuizOption'
import { api, ApiError } from '../lib/api'
import { isLinkResult, linkIn, type FoundProduct } from '../lib/productLink'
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
import { CheckDetails, PasteIngredients } from './AddByLink'
import { AlreadyHave, type NewProduct } from './AlreadyHave'

export const SEARCH_DELAY_MS = 250
/** A pasted link is whole; one typed by hand gets time to be finished. */
export const LINK_DELAY_MS = 300
export const TYPED_LINK_DELAY_MS = 1500

type View = { kind: 'search' } | { kind: 'confirm'; product: Product }
  /** `from` is where Back goes, when that isn't the search. */
  | { kind: 'byName'; start?: Partial<Custom>; source?: Source; from?: View }
  | { kind: 'check'; found: FoundProduct; source: Source; from?: View }
  | { kind: 'ingredients'; found: FoundProduct; source: Source; text: string }
  | { kind: 'alreadyHave'; body: AddBody; product: NewProduct; owned: ShelfRow[] }
  | { kind: 'fits'; added: ShelfRow; before: ShelfRow[]; after: ShelfRow[] }

/** Where a product was read from, and the list pasted for it: saved to review for the library. */
type Source = { link: string; ingredients?: string }

/** What `POST /api/shelf` takes. */
type AddBody = ({ productId: string } | ({ custom: Custom } & Partial<Source>)) & { usage?: Usage; retire?: string[] }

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

  /** The products here when this opened. Any other came from a try whose answer was lost. */
  const [opened] = useState(() => new Set(shelf.map((i) => i.id)))
  /** A save has failed since this opened, so what is on the server may differ from `shelf`. */
  const [unsure, setUnsure] = useState(false)

  /** The product as an earlier try saved it. One typed in or read from a link may have been corrected since, so all of it has to match. */
  const addedBefore = (body: AddBody, product: NewProduct) => (i: ShelfRow) =>
    !opened.has(i.id) && i.inUse && i.name === product.name && i.activeClass === product.activeClass
    && ('productId' in body || (i.step === product.step && i.brand === product.brand))
  /** The shelf without this product's own earlier try, which would look like a second one of its kind. */
  const shelfWithout = (body: AddBody, product: NewProduct) => shelf.filter((i) => !addedBefore(body, product)(i))

  /** This product's retired entry, which comes back instead of being added twice. */
  const retiredEntry = (body: AddBody) => ('productId' in body ? shelf.find((i) => !i.inUse && i.productId === body.productId) : undefined)

  /** Asks how to use the products together if one of this kind is already scheduled; otherwise adds it. */
  function add(body: AddBody, product: NewProduct) {
    setError(null)
    const owned = sameKindScheduled(shelfWithout(body, product), product, plan)
    if (owned.length) setView({ kind: 'alreadyHave', body, product, owned })
    else void save(body, product)
  }

  /** Shows the new shelf, with the product that was added. */
  function finish(after: ShelfRow[], id: string) {
    const before = shelf.filter((i) => i.id !== id || opened.has(i.id))
    onAdded(after)
    const item = after.find((i) => i.id === id)
    // Only a night active moves the week around; anything else goes straight back.
    if (item && isNightActive(item) && fitsYourWeek(before, after, id, plan).scheduled) setView({ kind: 'fits', added: item, before, after })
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
      const now = unsure ? await savedShelf() : shelf
      const entry = retiredEntry(body) ?? now.find(addedBefore(body, product))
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
      setUnsure(true)
      setTried([...(tried ?? []), ...(body.retire ?? [])])
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  /** A failed try may have been saved with its answer lost, so leaving it shows what the server has. */
  const catchUp = () => { if (tried) savedShelf().then(onAdded, () => {}) }

  const back = (to: View = { kind: 'search' }) => { catchUp(); setError(null); setTried(null); setView(to) }

  /** Adds a product that isn't in the catalogue. */
  const addCustom = (custom: Custom, source?: Source) => add({ custom, ...source }, { ...custom, brand: custom.brand ?? null, usage: 'auto' })

  /**
   * The form, filled in with what a link told us. Without a name, the step was
   * only a guess. Only the check screen says the product may join the library,
   * so only it passes on the `source`.
   */
  const fillIn = (found: FoundProduct, from?: View, source?: Source) => {
    setError(null)
    setView({ kind: 'byName', start: { ...customFrom(found), ...(!found.name && { step: undefined }) }, source, from })
  }

  /** Shows a product read from a link. One with no name needs the form, and one with no list needs the list. */
  function show(found: FoundProduct, source: Source, from?: View) {
    if (!found.ingredientsRead) setView({ kind: 'ingredients', found, source, text: '' })
    else if (!found.name) fillIn(found, from)
    else setView({ kind: 'check', found, source, from })
  }

  switch (view.kind) {
    case 'search':
      return <Search shelf={shelf} onCancel={onClose} onPick={(product) => setView({ kind: 'confirm', product })} onFound={(found, link) => show(found, { link })} onByName={() => setView({ kind: 'byName' })} />
    case 'confirm':
      return <Confirm product={view.product} saving={saving} error={error} onBack={() => back()} onAdd={(usage) => add({ productId: view.product.id, usage }, { ...view.product, usage })} />
    case 'byName':
      return <ByName start={view.start} saving={saving} error={error} onBack={() => back(view.from)} onAdd={(custom) => addCustom(custom, view.source)} />
    case 'check':
      return <CheckDetails found={view.found} saving={saving} error={error} onBack={() => back(view.from)} onAdd={() => addCustom(customFrom(view.found), view.source)} onChange={() => fillIn(view.found, view, view.source)} />
    case 'ingredients':
      return (
        <PasteIngredients
          found={view.found}
          start={view.text}
          onBack={() => back()}
          onRead={(found, text) => show(found, { ...view.source, ingredients: text }, { ...view, text })}
          onSkip={(found, text) => fillIn(found, { ...view, text })}
        />
      )
    case 'alreadyHave':
      return (
        <AlreadyHave
          product={view.product}
          existing={retiredEntry(view.body)}
          owned={view.owned}
          shelf={shelfWithout(view.body, view.product)}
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

/** Whether one letter was added, removed or changed, anywhere in the text. */
function isTyping(before: string, after: string): boolean {
  let start = 0
  while (start < before.length && before[start] === after[start]) start++
  let end = 0
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) end++
  return Math.max(before.length, after.length) - start - end <= 1
}

/** Debounced search of the catalogue, or a look at a pasted product link; products already on the shelf can't be added twice. */
function Search({ shelf, onCancel, onPick, onFound, onByName }: {
  shelf: ShelfRow[]
  onCancel: () => void
  onPick: (p: Product) => void
  onFound: (found: FoundProduct, link: string) => void
  onByName: () => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ query: string; products: Product[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notProduct, setNotProduct] = useState(false)
  /** Goes up to try the same text again. */
  const [attempt, setAttempt] = useState(0)
  /** The last change was more than one letter. */
  const [pasted, setPasted] = useState(false)
  const q = query.trim()
  const link = linkIn(q)
  const owned = new Set(shelf.filter((i) => i.inUse && i.productId).map((i) => i.productId))

  useEffect(() => {
    setNotProduct(false)
    if (!link) return
    let cancelled = false
    const id = setTimeout(async () => {
      try {
        const result = await api<unknown>('link', { method: 'POST', body: { url: link } })
        if (cancelled) return
        setError(null)
        if (!isLinkResult(result)) throw new Error('Unexpected answer')
        if (result.kind === 'found') return onFound(result, link)
        if (result.kind === 'notProduct') setNotProduct(true)
        // One already on the shelf shows as a result, which can't be added twice.
        else if (owned.has(result.product.id)) setResults({ query: q, products: [result.product] })
        else onPick(result.product)
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : 'We couldn’t read that link. Try again in a moment, or add it by name.')
      }
    }, pasted ? LINK_DELAY_MS : TYPED_LINK_DELAY_MS)
    return () => { cancelled = true; clearTimeout(id) }
    // The shelf only changes here to catch up after a failed save.
  }, [q, attempt])

  useEffect(() => {
    setError(null)
    if (q.length < 2 || link) { setResults(null); return }
    let cancelled = false
    const id = setTimeout(() => {
      api<{ products: Product[] }>(`products?q=${encodeURIComponent(q)}`)
        .then((r) => { if (!cancelled) { setResults({ query: q, products: Array.isArray(r?.products) ? r.products : [] }); setError(null) } })
        .catch((e: Error) => { if (!cancelled) { setResults({ query: q, products: [] }); setError(e.message) } })
    }, SEARCH_DELAY_MS)
    return () => { cancelled = true; clearTimeout(id) }
  }, [q, link, attempt])

  const current = results && results.query === q ? results : null
  /** Pasting the same link again changes nothing in the box, so after a failure that and Enter both try again. */
  const tryAgain = () => { if (error) setAttempt((n) => n + 1) }
  const reading = link !== null && !error && !notProduct && !current

  return (
    <main className="screen screen--nav">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onCancel}>Cancel</button>} title="Add product" />
      <div className="stack stack--tight">
        <label className={`search-field${notProduct ? ' search-field--invalid' : ''}`}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="5.75" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12 12l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search or paste a link"
            aria-invalid={notProduct}
            aria-describedby={notProduct ? 'link-error' : q.length < 2 ? 'link-help' : undefined}
            autoFocus
            value={query}
            onPaste={tryAgain}
            onKeyDown={(e) => { if (e.key === 'Enter') tryAgain() }}
            onChange={(e) => { setPasted(!isTyping(query, e.target.value)); setQuery(e.target.value) }}
          />
        </label>
        {q.length < 2 && <p id="link-help" className="footnote secondary">Paste the link to a product page from a brand or shop.</p>}
        {notProduct && <p id="link-error" role="alert" className="field-error">That link doesn’t open a product page. Paste the product’s own page, or add it by name.</p>}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      {reading && (
        <section className="list-section" role="status">
          <h2 className="footnote secondary list-section__title">Reading the page…</h2>
          <ul className="list">
            <li className="list-row">
              <span className="list-row__text"><span>Looking for the name and ingredients</span><span className="footnote secondary">This can take a few seconds</span></span>
            </li>
          </ul>
        </section>
      )}
      {(link ? current : q.length >= 2) && (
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
      <ProductHead name={product.name} detail={product.brand} focusName />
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

/** What to save for a product read from a link. A product holds one active: the first decides the plan. */
const customFrom = ({ name, brand, step, actives }: FoundProduct): Custom => ({ name, ...(brand && { brand }), step, activeClass: actives[0] ?? null })

/** Add a product that isn't in the catalogue, starting from what a link told us if there was one (Figma "Add product — By name"). */
function ByName({ start = {}, saving, error, onBack, onAdd }: { start?: Partial<Custom>; saving: boolean; error: string | null; onBack: () => void; onAdd: (c: Custom) => void }) {
  const [name, setName] = useState(start.name ?? '')
  const [brand, setBrand] = useState(start.brand ?? '')
  const [step, setStep] = useState<Step | null>(start.step ?? null)
  const [active, setActive] = useState<ActiveClass | null>(start.activeClass ?? null)
  const ready = name.trim().length > 0 && step !== null && !saving
  return (
    <main className="screen screen--nav">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onBack} disabled={saving}>Back</button>} title="Add by name" focusTitle />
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

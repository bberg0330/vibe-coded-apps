import { useState } from 'react'
import { plannedActive } from '../engine/week'
import { Button } from '../components/Button'
import { NavBar } from '../components/NavBar'
import { ProductHead } from '../components/ProductHead'
import { activesOnList, activesOnPart, mergeActives } from '../lib/ingredients'
import type { FoundProduct } from '../lib/productLink'
import { ACTIVE_OPTIONS, ACTIVE_PHRASE, activeHint, STEP_OPTIONS } from '../lib/shelf'
import { joinWithAnd } from '../lib/text'

/** What a link told us, to confirm before it's added (Figma "Add by link — Check, …"). */
export function CheckDetails({ found, saving, error, onBack, onAdd, onChange }: {
  found: FoundProduct
  saving: boolean
  error: string | null
  onBack: () => void
  onAdd: () => void
  onChange: () => void
}) {
  const [active = null, ...others] = found.actives
  const hint = activeHint(plannedActive({ step: found.step, activeClass: active }))
  return (
    <main className="screen screen--nav add-by-link">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onBack} disabled={saving}>Back</button>} title="Check the details" focusTitle />
      <ProductHead name={found.name} detail={found.brand} />
      <section className="stack stack--tight">
        <h3 className="headline">What we found</h3>
        <ul className="list">
          <li className="list-row">
            <span className="list-row__text">
              <span>{STEP_OPTIONS.find((o) => o.value === found.step)?.label}</span>
              <span className="footnote secondary">Step in your routine</span>
            </span>
          </li>
          <li className="list-row">
            <span className="list-row__text">
              <span>{active ? ACTIVE_OPTIONS.find((o) => o.value === active)?.label : 'No strong actives found'}</span>
              <span className="footnote secondary">{active ? 'Strong active' : 'We checked the ingredients list'}</span>
            </span>
          </li>
        </ul>
        {hint && <p className="footnote secondary">{hint}</p>}
        {others.length > 0 && <p className="footnote secondary">It also has {joinWithAnd(others.map((c) => ACTIVE_PHRASE[c]))}. Riseset plans it by the strong active above.</p>}
      </section>
      <div className="note">
        <p className="headline note__title">Check it against the packaging</p>
        <p className="subheadline note__body">Shop pages can be out of date. Riseset uses strong actives to plan your nights, so it’s worth a quick look.</p>
      </div>
      <p className="footnote secondary">We may add this product to the Riseset library. We never share who added it.</p>
      <div className="footer footer--sticky">
        {error && <p role="alert" className="field-error">{error}</p>}
        <Button disabled={saving} onClick={onAdd}>{saving ? 'Adding…' : 'Looks right, add it'}</Button>
        <Button variant="secondary" disabled={saving} onClick={onChange}>Change details</Button>
      </div>
    </main>
  )
}

/** Asks for the ingredients list when the page didn't give one (Figma "Add by link — Ingredients needed"). */
export function PasteIngredients({ found, start, onBack, onRead, onSkip }: {
  found: FoundProduct
  /** The list pasted earlier, after coming back to it. */
  start: string
  onBack: () => void
  onRead: (found: FoundProduct, text: string) => void
  /** `found` has any active named in what was pasted, even if the list isn't whole. */
  onSkip: (found: FoundProduct, text: string) => void
}) {
  const [text, setText] = useState(start)
  const [incomplete, setIncomplete] = useState(false)

  function check() {
    const onList = activesOnList(text)
    if (onList) onRead({ ...found, actives: mergeActives(found.actives, onList), ingredientsRead: true }, text)
    else setIncomplete(true)
  }

  return (
    <main className="screen screen--nav add-by-link">
      <NavBar left={<button type="button" className="text-button nav-bar__button" onClick={onBack}>Back</button>} title="Ingredients" focusTitle />
      {found.name && <ProductHead name={found.name} detail={found.brand ?? 'Name taken from the link. You can change it next.'} />}
      <section className="stack stack--tight">
        <h3 className="headline">We couldn’t read the ingredients</h3>
        <p className="footnote secondary">Some shops block this. Copy the ingredients list from the page and paste it here, and we’ll look for strong actives.</p>
      </section>
      <div className="field">
        <label className="footnote secondary" htmlFor="ingredients">Ingredients list</label>
        <textarea
          id="ingredients"
          className="input input--area"
          placeholder="e.g. Water, Glycerin, Niacinamide"
          value={text}
          aria-invalid={incomplete}
          aria-describedby={incomplete ? 'ingredients-error' : undefined}
          onChange={(e) => { setText(e.target.value); setIncomplete(false) }}
        />
        {incomplete && <p id="ingredients-error" role="alert" className="field-error">That doesn’t look like the whole list. Copy every ingredient, from first to last.</p>}
      </div>
      <div className="footer footer--sticky">
        <Button onClick={check}>Check ingredients</Button>
        <Button variant="secondary" onClick={() => onSkip({ ...found, actives: mergeActives(found.actives, activesOnPart(text)) }, text)}>Fill it in myself</Button>
      </div>
    </main>
  )
}

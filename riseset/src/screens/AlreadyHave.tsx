import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActiveClass, NightActiveClass, Usage } from '../engine/week'
import { Button, TextButton } from '../components/Button'
import { DayChip } from '../components/DayChip'
import { ProductRow } from '../components/ProductRow'
import { QuizOption } from '../components/QuizOption'
import { putBack, schedules, turnsPreview, withItem, type PlanContext, type ShelfRow } from '../lib/shelf'

/** The product being added or brought back, with the usage it would get. */
export type NewProduct = Pick<ShelfRow, 'name' | 'brand' | 'step' | 'activeClass' | 'usage'>

type Choice = 'swap' | 'alternate' | 'later'

const KIND: Record<NightActiveClass, { one: string; many: string }> = {
  retinoid: { one: 'a retinoid', many: 'retinoids' },
  aha: { one: 'an AHA', many: 'AHAs' },
  bha: { one: 'a BHA', many: 'BHAs' },
}
const kindOf = (c: ActiveClass | null) => KIND[c as NightActiveClass]

/** Stands in for the id the product gets once it is saved. */
const NEW_ID = 'new-product'

type Props = {
  product: NewProduct
  /** Its entry on the shelf, if it has one (retired, or not scheduled). */
  existing?: ShelfRow
  /** Opened from the Shelf rather than Add product, which changes the wording. */
  fromShelf?: boolean
  /** The same kind of products already in the routine; never empty. */
  owned: ShelfRow[]
  shelf: ShelfRow[]
  plan: PlanContext
  saving: boolean
  failed: boolean
  /** Called with what the choice adds to the save. */
  onSave: (choice: { retire?: string[]; usage?: Usage }) => void
  onCancel: () => void
}

/** Choose how to use two night actives of the same kind (Figma "Already have one — …"). Nothing is saved until Continue. */
export function AlreadyHave({ product, existing, fromShelf = false, owned, shelf, plan, saving, failed, onSave, onCancel }: Props) {
  const [choice, setChoice] = useState<Choice>('swap')
  const schedule = useMemo(() => schedules(shelf, plan), [shelf, plan])
  const { days, turns } = useMemo(() => {
    const added: ShelfRow = existing
      ? putBack(existing, product.usage, plan.changesOn)
      : { ...product, id: NEW_ID, productId: null, inUse: true, startedOn: plan.changesOn }
    return turnsPreview(withItem(shelf, added), added.id, plan)
  }, [shelf, product, existing, plan])
  const now = fromShelf && existing ? schedule.get(existing.id) : undefined
  // It opens from the end of a long form, so start at the top and let screen readers announce it.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const kind = kindOf(product.activeClass)
  const swapLabel = fromShelf
    ? `Use this one, retire the other${owned.length === 1 ? '' : 's'}`
    : `Use the new one, retire the ${owned.length === 1 ? 'old one' : 'others'}`
  const withBrand = (brand: string | null, status: string) => (brand ? `${brand} · ${status}` : status)

  const option = (value: Choice, label: string) => (
    <QuizOption label={label} selected={choice === value} disabled={saving} onSelect={() => setChoice(value)} />
  )
  const save = () => onSave(choice === 'swap' ? { retire: owned.map((i) => i.id) } : choice === 'later' ? { usage: 'not_scheduled' } : {})

  return (
    <main className="screen already-have">
      <div className="already-have__body">
        <header className="already-have__header">
          <h1 ref={heading} tabIndex={-1} className="large-title">You already have {owned.length === 1 ? kind.one : `${owned.length} ${kind.many}`}</h1>
          <p className="callout secondary">We never use two {kind.many} on the same night. Choose how to use them.</p>
        </header>
        <ul className="list" aria-label="The products">
          {owned.map((i) => {
            const when = schedule.get(i.id)!
            return <ProductRow key={i.id} name={i.name} brand={withBrand(i.brand, 'in use')} schedule={when.label} tone={when.tone} />
          })}
          {now
            ? <ProductRow name={product.name} brand={product.brand} schedule={now.label} tone={now.tone} />
            : <ProductRow name={product.name} brand={withBrand(product.brand, 'adding now')} schedule="New" tone="night" />}
        </ul>
        <div className="options" role="radiogroup" aria-label="How to use them">
          {option('swap', swapLabel)}
          {option('alternate', 'Alternate them on active nights')}
          {choice === 'alternate' && (
            <div className="turns">
              <ul className="week-strip week-strip--compact" aria-label="This week">
                {days.map((d) => <DayChip key={d.day} {...d} />)}
              </ul>
              <ul className="turns__list footnote secondary" aria-label="Whose turn it is">
                {turns.map((t) => <li key={t.when}>{t.when} · {t.name}</li>)}
              </ul>
            </div>
          )}
          {option('later', fromShelf ? 'Put it back, but don’t schedule it yet' : 'Add it, but don’t schedule it yet')}
        </div>
        {choice === 'later'
          ? <p className="tip">It stays on your shelf as Not scheduled. Your week doesn’t change.</p>
          : <p className="tip tip--caution">{fromShelf ? 'Been a while?' : 'New to your skin?'} Go gently. We’ll keep it to two active nights a week, with a rest night after each.</p>}
      </div>
      <div className="footer footer--sticky">
        {failed && !saving && <p role="alert" className="save-error">Couldn’t save that. Nothing has changed, so try again.</p>}
        <Button disabled={saving} onClick={save}>{saving ? 'Saving…' : failed ? 'Try again' : 'Continue'}</Button>
        <TextButton disabled={saving} onClick={onCancel}>Cancel</TextButton>
      </div>
    </main>
  )
}

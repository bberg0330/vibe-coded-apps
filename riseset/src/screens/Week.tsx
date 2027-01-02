import { useState } from 'react'
import { plannedActive } from '../engine/week'
import { Button } from '../components/Button'
import { DayChip } from '../components/DayChip'
import { NightRow } from '../components/NightRow'
import { QuizOption } from '../components/QuizOption'
import { RoutineStep } from '../components/RoutineStep'
import { Sheet } from '../components/Sheet'
import { api } from '../lib/api'
import { isIrritated } from '../lib/feeling'
import type { ArticleId } from '../content/learn'
import { dateLabel, routineView, stepLabel, type Feeling, type Week as WeekData, type WeekNight } from '../lib/today'
import {
  ADJUST_OPTIONS,
  dateNumber,
  isQuietWeek,
  nightProducts,
  nightTitle,
  nightWhen,
  planChanges,
  planUpdatedLead,
  recoveryCopy,
  shortDay,
} from '../lib/week'

type Props = { week: WeekData; skinType?: string | null; onWeekChanged: () => void; onGoToShelf: () => void; onOpenArticle?: (id: ArticleId) => void }

/**
 * Week (Figma "Week — This week" and states): the seven nights, a sheet per
 * night, and Adjust, which asks how skin feels and gives it recovery nights.
 */
export function Week({ week, skinType, onWeekChanged, onGoToShelf, onOpenArticle }: Props) {
  const [open, setOpen] = useState<WeekNight | null>(null)
  const [adjusting, setAdjusting] = useState(false)
  // An irritated answer shows "Plan updated" once the new week has loaded.
  const [updated, setUpdated] = useState<{ feeling: Feeling; before: WeekNight[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [undoing, setUndoing] = useState(false)
  const quiet = isQuietWeek(week)

  async function undo() {
    if (undoing) return
    setUndoing(true)
    setError(null)
    try {
      await api('skin', { method: 'DELETE' })
      setUpdated(null)
      onWeekChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUndoing(false)
    }
  }

  if (updated && week.checkinToday === updated.feeling) {
    return <PlanUpdated week={week} feeling={updated.feeling} before={updated.before} onDone={() => setUpdated(null)} onUndo={undo} undoing={undoing} error={error} />
  }

  const recovery = recoveryCopy(week)
  const thanks = !recovery && (week.checkinToday === 'fine' || week.checkinToday === 'breakout')
  const notes = quiet ? ['Add a retinoid or exfoliant to your shelf to plan active nights.', ...week.notes] : week.notes
  const skinSuffix = skinType && skinType !== 'changes' ? ` for ${skinType} skin` : ''

  return (
    <main className="screen week">
      <header className="week__header">
        <h1 className="large-title">This week</h1>
        <p className="subheadline secondary">Built from your shelf{skinSuffix}</p>
      </header>

      <ul className="week-strip" aria-label="This week">
        {week.nights.map((n) => (
          <DayChip key={n.date} day={shortDay(n.date)} date={dateNumber(n.date)} active={n.kind === 'active'} today={n.date === week.today} />
        ))}
      </ul>
      <p className="week__legend footnote secondary" aria-hidden="true">
        <span className="week__key week__key--active">Active night</span>
        <span className="week__key">Recovery night</span>
      </p>

      <ul className="nights" aria-label="Nights">
        {week.nights.map((n) => (
          <NightRow
            key={n.date}
            title={`${shortDay(n.date)} · ${nightTitle(n, quiet)}`}
            products={nightProducts(n)}
            kind={n.kind}
            when={nightWhen(n, week.today)}
            used={nightWhen(n, week.today) === 'past' && n.activeDone}
            onOpen={() => setOpen(n)}
          />
        ))}
      </ul>

      {!quiet && (
        <section className={`adjust-card${recovery || thanks ? ' adjust-card--calm' : ''}`} aria-label="Adjust">
          <div className="adjust-card__text">
            <h2 className="headline">{recovery?.title ?? (thanks ? 'Thanks.' : 'Skin feeling irritated?')}</h2>
            <p className="footnote">{recovery?.body ?? (thanks ? 'Your week stays as planned.' : 'Give it a few recovery nights.')}</p>
          </div>
          {recovery ? (
            week.recovery!.canUndo && <button type="button" className="adjust-card__action" onClick={undo} disabled={undoing}>Undo</button>
          ) : (
            <button type="button" className="adjust-card__action" onClick={() => setAdjusting(true)}>Adjust</button>
          )}
        </section>
      )}
      {recovery && onOpenArticle && (
        <button type="button" className="plan-note__link read-more" onClick={() => onOpenArticle('overdoing')}>Signs you’re overdoing actives<span aria-hidden="true"> ›</span></button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}

      {notes.length > 0 && (
        <section className="plan-note" aria-label="About your plan">
          {notes.map((t) => <p key={t} className="subheadline secondary">{t}</p>)}
          {quiet && <button type="button" className="plan-note__link" onClick={onGoToShelf}>Go to Shelf</button>}
        </section>
      )}

      {open && <NightSheet week={week} night={open} onWeekChanged={onWeekChanged} onClose={() => setOpen(null)} />}
      {adjusting && (
        <AdjustSheet
          onClose={() => setAdjusting(false)}
          onSaved={(feeling) => {
            setAdjusting(false)
            if (isIrritated(feeling)) setUpdated({ feeling, before: week.ahead })
            onWeekChanged()
          }}
        />
      )}
    </main>
  )
}

/** One night's steps. Tonight's can be ticked; other nights are read-only. */
function NightSheet({ week, night, onWeekChanged, onClose }: { week: WeekData; night: WeekNight; onWeekChanged: () => void; onClose: () => void }) {
  const tonight = night.date === week.today
  const view = routineView(week, 'night', night.date)
  const [done, setDone] = useState(() => view?.done ?? new Set<string>())
  const [error, setError] = useState<string | null>(null)

  async function toggle(id: string) {
    const next = !done.has(id)
    const set = (on: boolean) => setDone((d) => { const c = new Set(d); if (on) c.add(id); else c.delete(id); return c })
    set(next)
    setError(null)
    try {
      await api('checks', { method: 'POST', body: { day: night.date, routine: 'night', shelfItemId: id, done: next } })
      onWeekChanged()
    } catch (e) {
      set(!next)
      setError((e as Error).message)
    }
  }

  return (
    <Sheet labelledBy="night-title" onClose={onClose}>
      <p className="caption active-text">{dateLabel(night.date, 'night')}</p>
      <h2 id="night-title" className="title-2">{view?.title ?? 'Night'}</h2>
      <section><h3 className="headline">{tonight ? 'Why tonight' : 'Why this night'}</h3><p className="callout secondary">{night.reason}</p></section>
      <ul className="steps" aria-label="Steps">
        {night.steps.map((s, i) => (
          <RoutineStep
            key={s.id}
            stepType={stepLabel(i, s.step)}
            product={s.name}
            done={tonight && done.has(s.id)}
            active={!!plannedActive(s)}
            onToggle={tonight ? () => toggle(s.id) : undefined}
          />
        ))}
      </ul>
      {error && <p className="field-error" role="alert">{error}</p>}
      <Button variant="secondary" onClick={onClose} autoFocus>Done</Button>
    </Sheet>
  )
}

/** Adjust (Figma "Adjust — How is your skin?"): one answer, then "Adjust my week". */
function AdjustSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (feeling: Feeling) => void }) {
  const [feeling, setFeeling] = useState<Feeling | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!feeling) return
    setSaving(true)
    setError(null)
    try {
      await api('skin', { method: 'POST', body: { feeling } })
      onSaved(feeling)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Sheet labelledBy="adjust-title" onClose={onClose}>
      <h2 id="adjust-title" className="title-2">How does your skin feel?</h2>
      <p className="callout secondary">Pick what’s closest. We’ll adjust the next few nights.</p>
      <div className="stack stack--tight" role="radiogroup" aria-labelledby="adjust-title">
        {ADJUST_OPTIONS.map((o) => (
          <QuizOption key={o.value} label={o.label} selected={feeling === o.value} onSelect={() => setFeeling(o.value)} disabled={saving} />
        ))}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <Button onClick={save} disabled={!feeling || saving}>Adjust my week</Button>
    </Sheet>
  )
}

/** "Plan updated" (Figma "Adjust — Plan updated"): what changed, with a way back. */
function PlanUpdated({ week, feeling, before, onDone, onUndo, undoing, error }: {
  week: WeekData
  feeling: Feeling
  before: WeekNight[]
  onDone: () => void
  onUndo: () => void
  undoing: boolean
  error: string | null
}) {
  const changes = planChanges(before, week.ahead, week.today)
  return (
    <main className="screen plan-updated">
      <header className="stack stack--tight">
        <h1 className="large-title">Taking it easy for a few nights</h1>
        <p className="subheadline secondary">{planUpdatedLead(feeling)}</p>
      </header>
      <ul className="week-strip" aria-label="The next seven nights">
        {week.ahead.map((n) => (
          <DayChip key={n.date} day={shortDay(n.date)} date={dateNumber(n.date)} active={n.kind === 'active'} today={n.date === week.today} />
        ))}
      </ul>
      {changes.length > 0 && (
        <ul className="changes" aria-label="What changed">
          {changes.map((c) => (
            <li key={c.when + c.text} className="changes__row">
              <span className="footnote secondary">{c.when}</span>
              <span className="body">{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="derm-note footnote">Still stinging after 3 days, or swelling or blistering? Stop your actives and see a dermatologist.</p>
      <footer className="plan-updated__footer">
        <Button onClick={onDone}>Got it</Button>
        <button type="button" className="text-button" onClick={onUndo} disabled={undoing}>Undo changes</button>
        {error && <p className="field-error" role="alert">{error}</p>}
      </footer>
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'
import { plannedActive, type ShelfItem } from '../engine/week'
import { Button } from '../components/Button'
import { RoutineStep } from '../components/RoutineStep'
import { Sheet } from '../components/Sheet'
import { WeekCheckinCard } from '../components/WeekCheckin'
import { WhyCard } from '../components/WhyCard'
import { api } from '../lib/api'
import type { CheckinKind } from '../lib/feedback'
import { dueCheckin, readSnoozed, saveSnoozed, type Checkins } from '../lib/checkins'
import { articleForItem } from '../lib/learn'
import type { ArticleId } from '../content/learn'
import type { Routine } from '../lib/mode'
import {
  allDone,
  askCheckin,
  checkinThanks,
  currentRoutine,
  dateLabel,
  missedLastNight,
  routineName,
  routineView,
  routineWhen,
  stepLabel,
  stepsSummary,
  stepWhy,
  type Feeling,
  type RoutineView,
  type Week,
} from '../lib/today'

const FEELINGS: { value: Feeling; label: string }[] = [
  { value: 'fine', label: 'Fine' },
  { value: 'tight', label: 'Tight' },
  { value: 'red', label: 'Red' },
  { value: 'breakout', label: 'Breakout' },
]
const tickKey = (routine: Routine, day: string, id: string) => `${routine}|${day}|${id}`
const MINUTE = 60_000

/** Whether the missed-night note was dismissed for `day`; kept per device so it stays gone. */
const missedNoteKey = (day: string) => `riseset:missed-dismissed:${day}`
function readDismissed(day: string) {
  try { return localStorage.getItem(missedNoteKey(day)) === '1' } catch { return false }
}
function saveDismissed(day: string) {
  try { localStorage.setItem(missedNoteKey(day), '1') } catch { /* private mode: the note just comes back */ }
}

/**
 * Today (Figma "Today — Morning (rise)", "Today — Night (set)" and states):
 * the current routine to tick off, a Why card and per-step Why sheet, the
 * missed-night note, the skin check-in after an active night, the week 1 and
 * week 4 check-in card, and a link to the other routine.
 */
export function Today({ week, now, checkins = null, onAnswerCheckin, onWeekChanged, onAddProducts, onOpenArticle }: {
  week: Week
  now?: Date
  /** The week 1 / week 4 check-ins from `/api/me`; null hides the card. */
  checkins?: Checkins | null
  onAnswerCheckin?: (kind: CheckinKind) => void
  onWeekChanged: () => void
  onAddProducts: () => void
  onOpenArticle?: (id: ArticleId) => void
}) {
  // The clock moves on while the app stays open, so the routine flips from night to morning by itself.
  const [clock, setClock] = useState(() => now ?? new Date())
  useEffect(() => {
    if (now) return
    const id = setInterval(() => setClock(new Date()), MINUTE)
    return () => clearInterval(id)
  }, [now])
  const current = currentRoutine(week, clock)
  const [shown, setShown] = useState<{ routine: Routine; day: string }>(current)
  useEffect(() => setShown(current), [current.routine, current.day])
  // Ticks the user changed here; they win over the loaded week until it reloads.
  const [ticks, setTicks] = useState<Map<string, boolean>>(new Map())
  const [tickError, setTickError] = useState<string | null>(null)
  const [showSteps, setShowSteps] = useState(false)
  const [why, setWhy] = useState<ShelfItem | null>(null)
  const [missedDismissed, setMissedDismissed] = useState(() => readDismissed(week.today))
  const [snoozedOn, setSnoozedOn] = useState(readSnoozed)
  const checkinDue = dueCheckin(checkins, week.today, snoozedOn)
  const weekCheckin = checkinDue && (
    <WeekCheckinCard
      kind={checkinDue}
      onAnswer={() => onAnswerCheckin?.(checkinDue)}
      onSnooze={() => { saveSnoozed(week.today); setSnoozedOn(week.today) }}
    />
  )
  // The latest tap per step; an older request's failure never undoes a newer tap.
  const latest = useRef(new Map<string, number>())
  const [thanks, setThanks] = useState<string | null>(null)
  const [checkinError, setCheckinError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const withTicks = (v: RoutineView | null): RoutineView | null => {
    if (!v) return null
    const done = new Set(v.done)
    for (const s of v.steps) {
      const t = ticks.get(tickKey(v.routine, v.day, s.id))
      if (t === true) done.add(s.id)
      if (t === false) done.delete(s.id)
    }
    return { ...v, done }
  }
  const view = withTicks(routineView(week, shown.routine, shown.day))
  const otherRoutine: Routine = shown.routine === 'morning' ? 'night' : 'morning'
  const other = withTicks(routineView(week, otherRoutine, shown.day))
  const isCurrent = shown.routine === current.routine && shown.day === current.day

  if (!week.morning.length && week.nights.every((n) => !n.steps.length)) {
    return (
      <main className="screen today">
        <header className="today__header">
          <p className="caption active-text">{dateLabel(current.day, current.routine)}</p>
          <h1 className="large-title">Nothing to do yet</h1>
          <p className="subheadline secondary">Your routine is built from your shelf.</p>
        </header>
        {weekCheckin}
        <section className="card stack" aria-label="Get started">
          <p className="subheadline secondary">Add the cleanser, moisturiser and sunscreen you already own, and Riseset plans your mornings and nights around them.</p>
          <Button onClick={onAddProducts}>Add products</Button>
        </section>
      </main>
    )
  }

  async function toggle(v: RoutineView, item: ShelfItem) {
    const k = tickKey(v.routine, v.day, item.id)
    const done = !v.done.has(item.id)
    const tap = (latest.current.get(k) ?? 0) + 1
    latest.current.set(k, tap)
    setTicks((m) => new Map(m).set(k, done))
    setTickError(null)
    try {
      await api('checks', { method: 'POST', body: { day: v.day, routine: v.routine, shelfItemId: item.id, done } })
      onWeekChanged()
    } catch (e) {
      if (latest.current.get(k) !== tap) return
      setTicks((m) => new Map(m).set(k, !done))
      setTickError((e as Error).message)
    }
  }

  async function checkin(feeling: Feeling) {
    setSaving(true)
    setCheckinError(null)
    try {
      await api('skin', { method: 'POST', body: { feeling } })
      setThanks(checkinThanks(feeling, week.changesOn))
      onWeekChanged()
    } catch (e) {
      setCheckinError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const finished = !!view && allDone(view)

  return (
    <main className="screen today">
      <header className="today__header">
        <p className="caption active-text">{dateLabel(shown.day, shown.routine)}</p>
        <h1 className="large-title">{view?.title ?? (shown.routine === 'morning' ? 'Good morning' : 'Tonight')}</h1>
        <p className="subheadline secondary">{finished ? `All done for ${routineWhen(shown.routine)}` : view?.steps.length ? stepsSummary(view.steps) : 'Nothing planned'}</p>
      </header>

      {isCurrent && weekCheckin}

      {isCurrent && shown.routine === 'morning' && missedLastNight(week) && !missedDismissed && (
        <section className="note-card" aria-label="Last night">
          <div className="note-card__text">
            <h2 className="headline">You skipped last night</h2>
            <p className="subheadline secondary">
              No catch-up needed.{week.lastNight.activeName ? ` Doubling up on ${week.lastNight.activeName} can irritate.` : ''} Tonight carries on as planned.
            </p>
          </div>
          <button type="button" className="note-card__dismiss" aria-label="Dismiss" onClick={() => { saveDismissed(week.today); setMissedDismissed(true) }}><span aria-hidden="true">✕</span></button>
        </section>
      )}

      {isCurrent && shown.routine === 'morning' && (askCheckin(week) || thanks) && (
        <section className="card stack stack--tight checkin" aria-label="Skin check-in">
          {thanks ? (
            <p className="subheadline" role="status">{thanks}</p>
          ) : (
            <>
              <h2 className="headline">How’s your skin after last night?</h2>
              <p className="subheadline secondary">Optional. If it feels tight or red, we’ll give it a few recovery nights.</p>
              <div className="checkin__options" role="group" aria-label="How your skin feels">
                {FEELINGS.map((f) => (
                  <button key={f.value} type="button" className="checkin__option" disabled={saving} onClick={() => checkin(f.value)}>{f.label}</button>
                ))}
              </div>
              {checkinError && <p className="field-error" role="alert">{checkinError}</p>}
            </>
          )}
        </section>
      )}

      {view && finished && !showSteps ? (
        <div className="summary-row">
          <span className="secondary">{routineName(shown.routine)} routine done · {view.steps.length} of {view.steps.length}</span>
          <button type="button" className="summary-row__action" onClick={() => setShowSteps(true)}>Show steps</button>
        </div>
      ) : (
        view && view.steps.length > 0 && (
          <>
            {view.why && !finished && <WhyCard title={view.why.title} body={view.why.body} />}
            <ul className="steps" aria-label={`${routineName(shown.routine)} steps`}>
              {view.steps.map((s, i) => (
                <RoutineStep
                  key={s.id}
                  stepType={stepLabel(i, s.step)}
                  product={s.name}
                  done={view.done.has(s.id)}
                  active={!!plannedActive(s)}
                  onToggle={() => toggle(view, s)}
                  onWhy={plannedActive(s) || s.step === 'protect' ? () => setWhy(s) : undefined}
                />
              ))}
            </ul>
          </>
        )
      )}
      {tickError && <p className="field-error" role="alert">{tickError}</p>}

      {other && (
        <div className="summary-row">
          <span className="secondary">{otherSummary(other, isCurrent)}</span>
          <button
            type="button"
            className="summary-row__action"
            onClick={() => { setShowSteps(false); setShown(isCurrent ? { routine: otherRoutine, day: shown.day } : current) }}
          >
            {isCurrent ? (otherRoutine === 'night' ? 'Preview' : 'Show') : 'Back'}
          </button>
        </div>
      )}

      {why && view && <WhySheet item={why} routine={view.routine} stepIndex={view.steps.indexOf(why)} onClose={() => setWhy(null)} onOpenArticle={onOpenArticle && ((id) => { setWhy(null); onOpenArticle(id) })} />}
    </main>
  )
}

function otherSummary(other: RoutineView, fromCurrent: boolean) {
  if (!fromCurrent) return `Back to ${routineWhen(other.routine)}`
  if (other.routine === 'night') return `Tonight: ${other.title.toLowerCase()} · ${other.steps.length} steps`
  return allDone(other) ? `Morning routine done · ${other.steps.length} of ${other.steps.length}` : `This morning: ${other.steps.length} steps`
}

/** The Why sheet (Figma "Today — Why sheet"): Esc or Done closes it and focus returns. */
function WhySheet({ item, routine, stepIndex, onClose, onOpenArticle }: { item: ShelfItem; routine: Routine; stepIndex: number; onClose: () => void; onOpenArticle?: (id: ArticleId) => void }) {
  const text = stepWhy(item, routine)
  const article = onOpenArticle ? articleForItem(item) : null
  const open = article && onOpenArticle
  return (
    <Sheet labelledBy="why-title" onClose={onClose}>
      <p className={`caption${plannedActive(item) ? ' active-text' : ' secondary'}`}>{stepLabel(stepIndex, item.step)}</p>
      <h2 id="why-title" className="title-2">{item.name}</h2>
      <section><h3 className="headline">What it does</h3><p className="callout secondary">{text.what}</p></section>
      <section><h3 className="headline">{routine === 'morning' ? 'Why this morning' : 'Why tonight'}</h3><p className="callout secondary">{text.why}</p></section>
      <section><h3 className="headline">How to apply</h3><p className="callout secondary">{text.how}</p></section>
      {text.caution && <p className="sheet__caution footnote">{text.caution}</p>}
      {article && open && <button type="button" className="plan-note__link read-more" onClick={() => open(article.id)}>Read more: {article.title}<span aria-hidden="true"> ›</span></button>}
      <Button variant="secondary" onClick={onClose} autoFocus>Done</Button>
    </Sheet>
  )
}

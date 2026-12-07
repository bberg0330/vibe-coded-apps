import { useState } from 'react'
import { Button, TextButton } from '../components/Button'
import { QuizOption } from '../components/QuizOption'
import {
  canContinue, CONCERNS, EMPTY_ANSWERS, MAX_CONCERNS, minutesToTime, PREGNANCY, QUESTION_COUNT, REACTIVITY,
  SKIN_TYPES, timeToMinutes, toggleConcern, type QuizAnswers,
} from '../lib/quiz'

const QUESTIONS = [
  { title: 'What would you most like to change?', hint: `Pick up to ${MAX_CONCERNS}.` },
  { title: 'How does your skin feel by midday?', hint: 'Think about an ordinary day, a few hours after washing your face.' },
  { title: 'Does your skin react easily to new products?', hint: 'Stinging, redness or itching after trying something new.' },
  { title: 'Are you pregnant, trying to get pregnant, or breastfeeding?', hint: 'Some actives, like retinoids, aren’t recommended. Your answer only changes which products we schedule.' },
  { title: 'When do you usually do your routines?', hint: 'We’ll send a gentle reminder at these times. You can change them later.' },
]

/** The five-question onboarding quiz (Figma "Quiz — Skin type"). */
export function Quiz({ onDone, saving = false, initial = EMPTY_ANSWERS }: { onDone: (answers: QuizAnswers) => void; saving?: boolean; initial?: QuizAnswers }) {
  const [step, setStep] = useState(0)
  const [a, setA] = useState<QuizAnswers>(initial)
  const q = QUESTIONS[step]
  const last = step === QUESTION_COUNT - 1

  return (
    <main className="screen">
      <div className="quiz-top">
        <TextButton className="back" onClick={() => setStep((s) => s - 1)} disabled={step === 0 || saving} aria-label="Back">
          ‹ Back
        </TextButton>
        <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={QUESTION_COUNT} aria-valuenow={step + 1} aria-label="Quiz progress">
          {Array.from({ length: QUESTION_COUNT }, (_, i) => (
            <span key={i} className={i <= step ? 'progress__done' : undefined} />
          ))}
        </div>
      </div>
      <div className="stack">
        <p className="footnote secondary">Question {step + 1} of {QUESTION_COUNT}</p>
        <h1 className="large-title">{q.title}</h1>
        <p className="callout secondary">{q.hint}</p>
        <div className="options" role={step === 1 || step === 2 || step === 3 ? 'radiogroup' : 'group'} aria-label={q.title}>
          {step === 0 &&
            CONCERNS.map((c) => (
              <QuizOption
                key={c.value}
                multiple
                label={c.label}
                selected={a.concerns.includes(c.value)}
                disabled={!a.concerns.includes(c.value) && a.concerns.length >= MAX_CONCERNS}
                onSelect={() => setA({ ...a, concerns: toggleConcern(a.concerns, c.value) })}
              />
            ))}
          {step === 1 && SKIN_TYPES.map((o) => <QuizOption key={o.value} label={o.label} selected={a.skinType === o.value} onSelect={() => setA({ ...a, skinType: o.value })} />)}
          {step === 2 && REACTIVITY.map((o) => <QuizOption key={o.value} label={o.label} selected={a.reactivity === o.value} onSelect={() => setA({ ...a, reactivity: o.value })} />)}
          {step === 3 && PREGNANCY.map((o) => <QuizOption key={o.value} label={o.label} selected={a.pregnancy === o.value} onSelect={() => setA({ ...a, pregnancy: o.value })} />)}
          {step === 4 && (
            <>
              <label className="field">
                <span className="headline">Morning routine</span>
                <input className="input" type="time" value={minutesToTime(a.morningReminder)} onChange={(e) => { const m = timeToMinutes(e.target.value); if (!Number.isNaN(m)) setA({ ...a, morningReminder: m }) }} />
              </label>
              <label className="field">
                <span className="headline">Night routine</span>
                <input className="input" type="time" value={minutesToTime(a.eveningReminder)} onChange={(e) => { const m = timeToMinutes(e.target.value); if (!Number.isNaN(m)) setA({ ...a, eveningReminder: m }) }} />
              </label>
              {!canContinue(4, a) && <p aria-live="polite" className="field-error">Your night routine needs to come after your morning one.</p>}
            </>
          )}
        </div>
      </div>
      <div className="footer">
        <Button disabled={!canContinue(step, a) || saving} onClick={() => (last ? onDone(a) : setStep(step + 1))}>
          {last ? (saving ? 'Saving…' : 'See my results') : 'Continue'}
        </Button>
      </div>
    </main>
  )
}

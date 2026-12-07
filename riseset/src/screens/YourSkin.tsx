import { Button, TextButton } from '../components/Button'
import { describeSkin, type QuizAnswers } from '../lib/quiz'

/** Quiz results (Figma "Onboarding — Your skin"). */
export function YourSkin({ answers, onBuildWeek, onRetake }: { answers: QuizAnswers; onBuildWeek: () => void; onRetake: () => void }) {
  const s = describeSkin(answers)
  return (
    <main className="screen">
      <div className="stack">
        <p className="subheadline">Your skin</p>
        <h1 className="large-title">{s.title}</h1>
        <p className="callout secondary">{s.description}</p>
        <dl className="facts">
          <div><dt>Your goals</dt><dd>{s.goals}</dd></div>
          <div><dt>Go easy on</dt><dd className="active-text">{s.goEasyOn}</dd></div>
          <div><dt>Good fits</dt><dd className="recover-text">{s.goodFits}</dd></div>
        </dl>
        <p className="footnote secondary">
          This is a starting point, not a diagnosis. If something hurts, stings for long or looks infected, see a dermatologist.
        </p>
      </div>
      <div className="footer">
        <Button onClick={onBuildWeek}>Build my week</Button>
        <TextButton onClick={onRetake}>Retake the quiz</TextButton>
      </div>
    </main>
  )
}

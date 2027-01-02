import type { CSSProperties } from 'react'
import { FEEDBACK_ICONS, type FeedbackState } from './Feedback'

/**
 * Feedback on one line, for the top bar of a phone held sideways (Figma
 * "Feedback bar"). Longer words are set smaller to fit. Put it in an element
 * with the role `status` that is always there, or it may not be read out. CSS
 * class: .feedback-bar
 */
export function FeedbackBar({ state, line }: { state: FeedbackState; line: string }) {
  const Icon = FEEDBACK_ICONS[state]
  return (
    <div className={`feedback-bar feedback--${state}`} style={{ '--letters': line.length } as CSSProperties}>
      <Icon className="feedback__icon" />
      <p className="feedback__headline">{line}</p>
    </div>
  )
}

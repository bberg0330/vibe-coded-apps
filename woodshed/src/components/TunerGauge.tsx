import type { CSSProperties } from 'react'
import { CheckIcon } from './icons'

/** Cents from the middle to either end. */
const REACH = 50
const MARKS = Array.from({ length: 21 }, (_, index) => index * 5 - REACH)

type Props = {
  /** How far the string is from its note, or null to hide the needle. */
  cents: number | null
  isInTune: boolean
}

/**
 * A slip of paper with a scale from too low to too high. The needle shows the
 * string, and the middle turns green with a check once it is in tune. The
 * Feedback beside it says the same in words, so screen readers skip it. CSS
 * class: .gauge
 */
export function TunerGauge({ cents, isInTune }: Props) {
  return (
    <div className={`gauge${isInTune ? ' gauge--in-tune' : ''}`} aria-hidden="true">
      <div className="gauge__scale">
        <span className="gauge__target" />
        {MARKS.map((mark) => (
          <span key={mark} className={`gauge__at gauge__mark ${markSize(mark)}`} style={at(mark)} />
        ))}
        {isInTune && <CheckIcon className="gauge__check" />}
        {!isInTune && cents !== null && <span className="gauge__at gauge__needle" style={at(cents)} />}
      </div>
      <span className="gauge__end">Too low</span>
      <span className="gauge__end">Too high</span>
    </div>
  )
}

/** A phone has room for only the long marks at the middle and ends, and a short one every 10 cents. */
function markSize(mark: number): string {
  if (mark === 0) return 'gauge__mark--long gauge__mark--middle'
  if (mark % REACH === 0) return 'gauge__mark--long'
  if (mark % 25 === 0) return 'gauge__mark--long gauge__mark--wide-only'
  return mark % 10 === 0 ? '' : 'gauge__mark--wide-only'
}

/** Where a number of cents sits: -1 is the low end of the scale, 1 the high end. */
function at(cents: number) {
  const place = Math.max(-1, Math.min(1, cents / REACH))
  return { '--place': place } as CSSProperties
}

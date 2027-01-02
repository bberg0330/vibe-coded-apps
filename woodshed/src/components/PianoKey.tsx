import type { CSSProperties } from 'react'
import { keyName, MIDDLE_C, type PianoKeyPlace } from '../music/keyboard'
import { CheckIcon, CrossIcon, PointerIcon, SharpSign } from './icons'

/** `shown` is the key to play. `right` and `wrong` grade a note the learner played. */
export type KeyMark = 'shown' | 'right' | 'wrong'
export type KeyState = 'rest' | 'pressed' | KeyMark

type Props = {
  place: PianoKeyPlace
  state: KeyState
  /** The computer's key that plays it, once that keyboard is in use. */
  computerLetter?: string
  /** Plays it for someone who can't hold it down, such as with a screen reader. Left out on a piano that only shows notes. */
  onTap?: () => void
}

/**
 * One key of the piano (Figma "Piano key"). A C always shows its name, any
 * other key only while pressed, shown or graded, when a dot, ▼, check or ✕
 * marks it too. CSS classes: .piano-key, .piano-key--black, .piano-key--pressed,
 * .piano-key--shown, .piano-key--right and .piano-key--wrong
 */
export function PianoKey({ place, state, computerLetter, onTap }: Props) {
  const { midi, pitch, isBlack, whiteKeysBefore } = place
  const showsName = state !== 'rest' || (pitch.letter === 'C' && !isBlack)
  const isMiddleC = midi === MIDDLE_C
  const classes = ['piano-key', isBlack && 'piano-key--black', state !== 'rest' && `piano-key--${state}`]
  const looks = {
    className: classes.filter(Boolean).join(' '),
    style: { '--white-keys-before': whiteKeysBefore } as CSSProperties,
  }
  const face = (
    <>
      {computerLetter && <span className="piano-key__computer">{computerLetter}</span>}
      {state === 'pressed' && <span className="piano-key__dot" />}
      {state === 'shown' && <PointerIcon className="piano-key__pointer" />}
      {state === 'right' && <CheckIcon className="piano-key__grade" />}
      {state === 'wrong' && <CrossIcon className="piano-key__grade" />}
      <span className="piano-key__name">
        {showsName && isMiddleC && <span className="piano-key__middle">Middle</span>}
        {showsName && (
          <span className="piano-key__letter">
            {pitch.letter}
            {isBlack && <SharpSign className="piano-key__sharp" />}
          </span>
        )}
      </span>
    </>
  )
  if (!onTap) return <div {...looks}>{face}</div>
  return (
    <button
      type="button"
      {...looks}
      data-midi={midi}
      aria-label={keyName(midi)}
      // A press by finger or mouse is the piano's to handle. Only other ways of pressing a button count 0 clicks.
      onClick={({ detail }) => detail === 0 && onTap()}
    >
      {face}
    </button>
  )
}

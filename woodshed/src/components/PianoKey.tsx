import type { CSSProperties } from 'react'
import { keyName, MIDDLE_C, type PianoKeyPlace } from '../music/keyboard'
import { SharpSign } from './icons'

type Props = {
  place: PianoKeyPlace
  isPressed: boolean
  /** The computer's key that plays it, once that keyboard is in use. */
  computerLetter?: string
  /** Plays it for someone who can't hold it down, such as with a screen reader. */
  onTap: () => void
}

/**
 * One key of the piano (Figma "Piano key"). A C always shows its name, any
 * other key only while pressed, when a dot marks it too. CSS classes:
 * .piano-key, .piano-key--black and .piano-key--pressed
 */
export function PianoKey({ place, isPressed, computerLetter, onTap }: Props) {
  const { midi, pitch, isBlack, whiteKeysBefore } = place
  const showsName = isPressed || (pitch.letter === 'C' && !isBlack)
  const isMiddleC = midi === MIDDLE_C
  const classes = ['piano-key', isBlack && 'piano-key--black', isPressed && 'piano-key--pressed']
  return (
    <button
      type="button"
      className={classes.filter(Boolean).join(' ')}
      style={{ '--white-keys-before': whiteKeysBefore } as CSSProperties}
      data-midi={midi}
      aria-label={keyName(midi)}
      // A press by finger or mouse is the piano's to handle. Only other ways of pressing a button count 0 clicks.
      onClick={({ detail }) => detail === 0 && onTap()}
    >
      {computerLetter && <span className="piano-key__computer">{computerLetter}</span>}
      {isPressed && <span className="piano-key__dot" />}
      <span className="piano-key__name">
        {showsName && isMiddleC && <span className="piano-key__middle">Middle</span>}
        {showsName && (
          <span className="piano-key__letter">
            {pitch.letter}
            {isBlack && <SharpSign className="piano-key__sharp" />}
          </span>
        )}
      </span>
    </button>
  )
}

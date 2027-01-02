import type { CSSProperties } from 'react'
import type { FretPlace } from '../music/fretboard'
import { pitchName } from '../music/pitch'
import { ordinal, stringOrdinal, type Tuning } from '../music/tuning'

const FRETS = [1, 2, 3, 4, 5]

type Props = {
  tuning: Tuning
  place: FretPlace
  /** The name to print on the dot. */
  note: string
}

/**
 * The end of a guitar's neck, with a dot where a finger goes, or on the name of
 * a string played open. The thinnest string is at the top, as in guitar music.
 * It fills the height it is given. CSS class: .fretboard
 */
export function Fretboard({ tuning, place, note }: Props) {
  const strings = tuning.toReversed()
  const where = place.fret === 0 ? 'no fingers down' : `${ordinal(place.fret)} fret`
  const at = (row: number, fret = 0) => ({ '--row': row, '--fret': fret }) as CSSProperties
  return (
    <div
      className="fretboard"
      role="img"
      aria-label={`${note}: ${stringOrdinal(place.string)} string, ${where}`}
    >
      <span className="fretboard__end" style={at(0)}>
        Thinnest
      </span>
      <span className="fretboard__end" style={at(strings.length - 1)}>
        Thickest
      </span>
      <span className="fretboard__nut" />
      {FRETS.map((fret) => (
        <span key={fret} className="fretboard__fret" style={at(0, fret)} />
      ))}
      {strings.map((string, row) => (
        <span key={string.number} className="fretboard__string" style={at(row)} />
      ))}
      {strings.map((string, row) => (
        <span key={string.number} className="fretboard__name" style={at(row)}>
          {pitchName(string.open)}
        </span>
      ))}
      <span
        className={`fretboard__dot${place.fret === 0 ? ' fretboard__dot--open' : ''}`}
        style={at(strings.indexOf(place.string), place.fret)}
      >
        {note}
      </span>
    </div>
  )
}

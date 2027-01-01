import { parsePitch, pitchId, type Pitch } from '../music/pitch'

export type Clef = 'treble' | 'bass'

/** One thing to learn: reading this note on this clef. */
export type Card = {
  clef: Clef
  pitch: Pitch
}

/** The card's name in the answer log, such as `treble:E5`. Stored, so its format can't change. */
export function cardId({ clef, pitch }: Card): string {
  return `${clef}:${pitchId(pitch)}`
}

/** Cards for several notes on one clef: `cards('treble', 'E5 F5 G5')`. */
export function cards(clef: Clef, pitches: string): Card[] {
  return pitches.split(' ').map((pitch) => ({ clef, pitch: parsePitch(pitch) }))
}

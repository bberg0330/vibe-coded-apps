import type { Letter, Pitch } from './pitch'

export type Clef = 'treble' | 'bass'

const STEPS_ABOVE_C: Record<Letter, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }

/** The note on the bottom line: E4 in treble clef, G2 in bass clef. */
const BOTTOM_LINE: Record<Clef, number> = { treble: 4 * 7 + 2, bass: 2 * 7 + 4 }

/**
 * Where a note sits: 0 is the bottom line, 1 the space above it, 8 the top
 * line. Sharps and flats sit with their letter, so they don't count.
 */
export function staffStep({ letter, octave }: Pitch, clef: Clef): number {
  return octave * 7 + STEPS_ABOVE_C[letter] - BOTTOM_LINE[clef]
}

import { soundingMidi } from './instrument'
import type { Pitch } from './pitch'
import { openMidi, ordinal, type GuitarString, type Tuning } from './tuning'

/** Where a finger goes. Fret 0 is the open string, with no finger down. */
export type FretPlace = { string: GuitarString; fret: number }

/** Where the finger goes along the string, in words: `no fingers down`, `3rd fret`. */
export function fretName({ fret }: FretPlace): string {
  return fret === 0 ? 'no fingers down' : `${ordinal(fret)} fret`
}

/** The place nearest the end of the neck to play a written note, where beginners start. Null if the guitar can't go that low. */
export function easiestPlace(written: Pitch, tuning: Tuning): FretPlace | null {
  const midi = soundingMidi(written, 'guitar')
  const places = tuning
    .map((string) => ({ string, fret: midi - openMidi(string) }))
    .filter(({ fret }) => fret >= 0)
    .sort((a, b) => a.fret - b.fret)
  return places[0] ?? null
}

import { parsePitch, toMidi, type Pitch } from './pitch'

/** One string of a guitar: its number (1 is the thinnest) and the pitch heard when it is plucked open. */
export type GuitarString = { number: number; open: Pitch }

/** Strings from thickest to thinnest, the order they are tuned in. */
export type Tuning = readonly GuitarString[]

export const STANDARD_TUNING: Tuning = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'].map((open, index) => ({
  number: 6 - index,
  open: parsePitch(open),
}))

/** How guitarists name a string: `6th`, `1st`. */
export function stringOrdinal({ number }: GuitarString): string {
  return ordinal(number)
}

/** A place in a short row, such as a string or a fret: `1st`, `6th`. Good up to 20. */
export function ordinal(number: number): string {
  return `${number}${['th', 'st', 'nd', 'rd'][number] ?? 'th'}`
}

/** The MIDI number of an open string. */
export function openMidi({ open }: GuitarString): number {
  return toMidi(open)
}

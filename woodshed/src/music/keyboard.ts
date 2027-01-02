import { fromMidi, parsePitch, spokenName, toMidi, type Pitch } from './pitch'

export const MIDDLE_C = toMidi(parsePitch('C4'))
export const OCTAVE = 12
const WHITE_KEYS_IN_OCTAVE = 7
/** The piano reaches from two octaves below middle C to two above. */
export const LOWEST_START = MIDDLE_C - 2 * OCTAVE
const HIGHEST_C = MIDDLE_C + 2 * OCTAVE

export type PianoKeyPlace = {
  midi: number
  /** Black keys are spelled as sharps. */
  pitch: Pitch
  isBlack: boolean
  /** How many white keys are to its left. A black key sits on the line after the last of them. */
  whiteKeysBefore: number
}

/** The keys of a piano that starts on the C `start` and has so many white keys, from left to right. */
export function pianoKeys(start: number, whiteKeys: number): PianoKeyPlace[] {
  const keys: PianoKeyPlace[] = []
  for (let midi = start, whiteKeysBefore = 0; whiteKeysBefore < whiteKeys; midi++) {
    const pitch = fromMidi(midi)
    const isBlack = pitch.accidental !== 0
    keys.push({ midi, pitch, isBlack, whiteKeysBefore })
    if (!isBlack) whiteKeysBefore++
  }
  return keys
}

/** What a key is called in words: `E`, `F sharp`, `Middle C`. */
export function keyName(midi: number): string {
  return midi === MIDDLE_C ? 'Middle C' : spokenName(fromMidi(midi))
}

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six']
const ORDINAL = ['first', 'second', 'third']

/** Where to find a key on a piano with these keys, counted from a C: `two white keys right of the second C`. */
export function wherePianoKey(midi: number, keys: readonly PianoKeyPlace[]): string {
  const { pitch, isBlack, whiteKeysBefore } = keys.find((key) => key.midi === midi)!
  const nth = ORDINAL[Math.floor(whiteKeysBefore / WHITE_KEYS_IN_OCTAVE)]
  if (isBlack) return `the black key just right of the ${nth} ${pitch.letter}`
  const fromC = whiteKeysBefore % WHITE_KEYS_IN_OCTAVE
  if (pitch.letter === 'C') return `the ${nth} C`
  return `${COUNT[fromC]} white ${fromC === 1 ? 'key' : 'keys'} right of the ${nth} C`
}

/** The last C that a piano with so many white keys can start on. */
export function highestStart(whiteKeys: number): number {
  return HIGHEST_C - Math.floor((whiteKeys - 1) / WHITE_KEYS_IN_OCTAVE) * OCTAVE
}

/** Moves the start of a piano by so many octaves, as far as it goes. */
export function moveStart(start: number, octaves: number, whiteKeys: number): number {
  return Math.min(Math.max(start + octaves * OCTAVE, LOWEST_START), highestStart(whiteKeys))
}

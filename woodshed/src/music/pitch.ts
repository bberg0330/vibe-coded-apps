export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'

/** -1 is a flat, 0 a natural, 1 a sharp. */
export type Accidental = -1 | 0 | 1

/**
 * A note as it is written. F♯ and G♭ sound the same but sit on different
 * lines, so a pitch keeps its spelling and only becomes a MIDI number to be
 * played or graded. Octave 4 starts at middle C.
 */
export type Pitch = {
  letter: Letter
  accidental: Accidental
  octave: number
}

/** How to spell the black keys, which each have two names. */
export type BlackKeys = 'sharps' | 'flats'

const SEMITONES_ABOVE_C: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SHARP_SPELLINGS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_SPELLINGS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** Reads `E5`, `F#4` or `Bb3`. Throws on anything else, since pitches are written by us, not the learner. */
export function parsePitch(text: string): Pitch {
  const match = /^([A-G])([#b]?)(-?\d+)$/.exec(text)
  if (!match) throw new Error(`Not a pitch: "${text}"`)
  return {
    letter: match[1] as Letter,
    accidental: match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0,
    octave: Number(match[3]),
  }
}

/** The inverse of `parsePitch`, for ids and storage. */
export function pitchId({ letter, accidental, octave }: Pitch): string {
  return `${letter}${accidental === 1 ? '#' : accidental === -1 ? 'b' : ''}${octave}`
}

/** The name to show the learner: `E`, `F♯`, `B♭`. */
export function pitchName({ letter, accidental }: Pitch): string {
  return `${letter}${accidental === 1 ? '♯' : accidental === -1 ? '♭' : ''}`
}

/** Several names in words: `E`, `E and G`, `E, F and G`. */
export function spokenList(pitches: readonly Pitch[]): string {
  const names = pitches.map(spokenName)
  const last = names.pop() ?? ''
  return names.length ? `${names.join(', ')} and ${last}` : last
}

/** The name in words, as it is said: `E`, `F sharp`, `B flat`. */
export function spokenName({ letter, accidental }: Pitch): string {
  return `${letter}${accidental === 1 ? ' sharp' : accidental === -1 ? ' flat' : ''}`
}

export function toMidi({ letter, accidental, octave }: Pitch): number {
  return (octave + 1) * 12 + SEMITONES_ABOVE_C[letter] + accidental
}

/** Spells a whole MIDI number, using sharps or flats for the black keys. */
export function fromMidi(midi: number, blackKeysAs: BlackKeys = 'sharps'): Pitch {
  const spellings = blackKeysAs === 'flats' ? FLAT_SPELLINGS : SHARP_SPELLINGS
  const pitchClass = ((midi % 12) + 12) % 12
  return parsePitch(`${spellings[pitchClass]}${Math.floor(midi / 12) - 1}`)
}

import { fromMidi, toMidi, type Pitch } from './pitch'

export type Instrument = 'guitar' | 'piano'

/** Semitones from the written note to the one heard. Guitar music is written an octave above where it sounds. */
const TRANSPOSITION: Record<Instrument, number> = { guitar: -12, piano: 0 }

/** The MIDI number heard when `instrument` plays a written pitch. */
export function soundingMidi(written: Pitch, instrument: Instrument): number {
  return toMidi(written) + TRANSPOSITION[instrument]
}

/** How a heard MIDI number is written for `instrument`. */
export function writtenPitch(midi: number, instrument: Instrument, blackKeysAs?: 'sharps' | 'flats'): Pitch {
  return fromMidi(midi - TRANSPOSITION[instrument], blackKeysAs)
}

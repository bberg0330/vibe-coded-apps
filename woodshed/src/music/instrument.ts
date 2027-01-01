import { fromMidi, toMidi, type BlackKeys, type Pitch } from './pitch'

export type InstrumentKind = 'guitar' | 'piano'

/** Semitones from the written note to the one heard. Guitar music is written an octave above where it sounds. */
const TRANSPOSITION: Record<InstrumentKind, number> = { guitar: -12, piano: 0 }

/** The MIDI number heard when `instrument` plays a written pitch. */
export function soundingMidi(written: Pitch, instrument: InstrumentKind): number {
  return toMidi(written) + TRANSPOSITION[instrument]
}

/** How a heard MIDI number is written for `instrument`. */
export function writtenPitch(midi: number, instrument: InstrumentKind, blackKeysAs?: BlackKeys): Pitch {
  return fromMidi(midi - TRANSPOSITION[instrument], blackKeysAs)
}

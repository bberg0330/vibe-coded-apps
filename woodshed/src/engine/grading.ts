import { soundingMidi, writtenPitch, type InstrumentKind } from '../music/instrument'
import type { Pitch } from '../music/pitch'

export type Grade = {
  /** `octave`: the right letter, too high or too low. The learner is told so, and it still isn't right. */
  outcome: 'right' | 'octave' | 'wrong'
  /** What was played, as it would be written, to name it and mark it on the staff. */
  played: Pitch
}

/**
 * Compares one heard note with the written note the learner was asked for.
 * `heardMidi` is a whole number: the microphone rounds to the nearest note first.
 */
export function gradeNote(expected: Pitch, instrument: InstrumentKind, heardMidi: number): Grade {
  const difference = heardMidi - soundingMidi(expected, instrument)
  if (difference % 12 === 0) {
    const played = { ...expected, octave: expected.octave + difference / 12 }
    return { outcome: difference === 0 ? 'right' : 'octave', played }
  }
  const blackKeysAs = expected.accidental === -1 ? 'flats' : 'sharps'
  return { outcome: 'wrong', played: writtenPitch(heardMidi, instrument, blackKeysAs) }
}

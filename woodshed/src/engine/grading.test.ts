import type { InstrumentKind } from '../music/instrument'
import { parsePitch, pitchId } from '../music/pitch'
import { gradeNote } from './grading'

function grade(expected: string, instrument: InstrumentKind, heardMidi: number) {
  const { outcome, played } = gradeNote(parsePitch(expected), instrument, heardMidi)
  return [outcome, pitchId(played)]
}

test('the same written note is right on either instrument, at its own sounding pitch', () => {
  expect(grade('E5', 'guitar', 64)).toEqual(['right', 'E5'])
  expect(grade('E5', 'piano', 76)).toEqual(['right', 'E5'])
})

test('a wrong note is named and placed as it would be written', () => {
  expect(grade('E5', 'guitar', 65)).toEqual(['wrong', 'F5'])
})

test('the right letter in another octave is its own outcome', () => {
  expect(grade('E5', 'guitar', 40)).toEqual(['octave', 'E3'])
  expect(grade('E5', 'piano', 88)).toEqual(['octave', 'E6'])
})

test('spells what was played the way the music is written', () => {
  expect(grade('Bb4', 'piano', 68)).toEqual(['wrong', 'Ab4'])
  expect(grade('F#4', 'piano', 68)).toEqual(['wrong', 'G#4'])
  expect(grade('Cb5', 'piano', 71)).toEqual(['right', 'Cb5'])
})

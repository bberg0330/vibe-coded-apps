import { soundingMidi, writtenPitch } from './instrument'
import { parsePitch, pitchId } from './pitch'

test('the open guitar strings sound an octave below where they are written', () => {
  const written = ['E3', 'A3', 'D4', 'G4', 'B4', 'E5']
  expect(written.map((id) => soundingMidi(parsePitch(id), 'guitar'))).toEqual([40, 45, 50, 55, 59, 64])
})

test('the piano sounds where it is written', () => {
  expect(soundingMidi(parsePitch('E5'), 'piano')).toBe(76)
})

test('a heard note is written back where the learner reads it', () => {
  expect(pitchId(writtenPitch(64, 'guitar'))).toBe('E5')
  expect(pitchId(writtenPitch(76, 'piano'))).toBe('E5')
  expect(pitchId(writtenPitch(58, 'guitar', 'flats'))).toBe('Bb4')
})

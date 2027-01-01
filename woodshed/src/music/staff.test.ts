import { parsePitch } from './pitch'
import { staffStep } from './staff'

test.each([
  ['E4', 'treble', 0],
  ['F4', 'treble', 1],
  ['F5', 'treble', 8],
  ['C4', 'treble', -2],
  ['E3', 'treble', -7],
  ['G2', 'bass', 0],
  ['A3', 'bass', 8],
  ['C4', 'bass', 10],
] as const)('%s in %s clef is %i steps above the bottom line', (pitch, clef, step) => {
  expect(staffStep(parsePitch(pitch), clef)).toBe(step)
})

test('a sharp or flat sits with its letter', () => {
  expect(staffStep(parsePitch('F#5'), 'treble')).toBe(8)
  expect(staffStep(parsePitch('Gb5'), 'treble')).toBe(9)
})

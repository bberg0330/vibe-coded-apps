import { frequencyToMidi, midiToFrequency } from './frequency'

test('concert A is 440 Hz', () => {
  expect(frequencyToMidi(440)).toBe(69)
  expect(midiToFrequency(40)).toBeCloseTo(82.41, 2)
})

test('keeps the cents between notes', () => {
  expect(frequencyToMidi(midiToFrequency(64.25))).toBeCloseTo(64.25, 10)
})

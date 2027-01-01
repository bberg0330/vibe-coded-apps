import { midiToFrequency } from './frequency'
import { openMidi, STANDARD_TUNING, stringOrdinal } from './tuning'

test('standard tuning runs from the thick 6th string to the thin 1st', () => {
  expect(STANDARD_TUNING.map(stringOrdinal)).toEqual(['6th', '5th', '4th', '3rd', '2nd', '1st'])
  const frequencies = STANDARD_TUNING.map((string) => midiToFrequency(openMidi(string)))
  expect(frequencies.map((hertz) => Number(hertz.toFixed(1)))).toEqual([82.4, 110, 146.8, 196, 246.9, 329.6])
})

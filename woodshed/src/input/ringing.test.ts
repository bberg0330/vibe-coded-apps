import { midiToFrequency } from '../music/frequency'
import { levelOf } from './pitchDetector'
import { cancelNotes, hasOwnTone } from './ringing'
import { pluckedStrings, SAMPLE_RATE } from './testSounds'

const [B3, E4] = [midiToFrequency(59), midiToFrequency(64)]
/** A tenth of a second, a moment after the pluck. */
const moment = (sound: Float32Array) => sound.slice(4800, 9600)
/** The start is spoiled by cancelling. */
const settled = (sound: Float32Array) => sound.subarray(1000)

test('cancelling a note removes it and leaves the others', () => {
  const alone = moment(pluckedStrings(0.3, [{ midi: 59, at: 0 }]))
  const before = levelOf(alone)
  cancelNotes(alone, [B3], SAMPLE_RATE)
  expect(levelOf(settled(alone))).toBeLessThan(before * 0.1)

  const plucks = [59, 64].map((midi) => ({ midi, at: 0 }))
  const both = moment(pluckedStrings(0.3, plucks))
  cancelNotes(both, [B3], SAMPLE_RATE)
  expect(hasOwnTone(settled(both), E4, SAMPLE_RATE)).toBe(true)
  expect(levelOf(settled(both))).toBeGreaterThan(before * 0.5)
})

test('a note has its own tone, and the phantom below two notes does not', () => {
  const plucks = [60, 67].map((midi) => ({ midi, at: 0 }))
  const both = moment(pluckedStrings(0.3, plucks))
  expect(hasOwnTone(both, midiToFrequency(60), SAMPLE_RATE)).toBe(true)
  // Both line up at C2, which nobody played.
  expect(hasOwnTone(both, midiToFrequency(36), SAMPLE_RATE)).toBe(false)
})

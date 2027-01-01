import { frequencyToMidi, midiToFrequency } from '../music/frequency'
import { createPitchDetector } from './pitchDetector'
import { hiss, pluckedStrings, SAMPLE_RATE } from './testSounds'

const detector = createPitchDetector(SAMPLE_RATE)
const hear = (sound: Float32Array) => detector.detect(sound.subarray(4800, 4800 + detector.size))

test('measures every note from a low string tuned down to the top of the neck, within 3 cents', () => {
  for (let midi = 36; midi <= 86; midi += 1.1) {
    const heard = hear(pluckedStrings(0.3, [{ midi, at: 0 }]))
    expect(Math.abs(frequencyToMidi(heard!) - midi)).toBeLessThan(0.03)
  }
})

test('hears nothing in silence, hiss or a sound too faint to trust', () => {
  expect(hear(new Float32Array(9600))).toBeNull()
  expect(hear(hiss(0.3, 0.1))).toBeNull()
  expect(hear(pluckedStrings(0.3, [{ midi: 64, at: 0, loudness: 0.001 }]))).toBeNull()
})

test('midiToFrequency and the detector agree on concert A', () => {
  expect(hear(pluckedStrings(0.3, [{ midi: 69, at: 0 }]))).toBeCloseTo(midiToFrequency(69), 0)
})

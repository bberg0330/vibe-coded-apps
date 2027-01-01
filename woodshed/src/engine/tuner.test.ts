import { midiToFrequency } from '../music/frequency'
import { openMidi, STANDARD_TUNING } from '../music/tuning'
import { chooseString, hear, pluck, startTuning, verdictOn, type TunerState } from './tuner'

const [sixth, fifth, fourth, , second, first] = STANDARD_TUNING

/** Plucks a string, `cents` from its note, for some seconds of readings. */
function play(state: TunerState, string = state.current!, cents = 0, seconds = 1, from = 0): TunerState {
  return ring(pluck(state), string, cents, seconds, from)
}

/** Goes on hearing a string that was plucked before. */
function ring(state: TunerState, string = state.current!, cents = 0, seconds = 1, from = 0): TunerState {
  const frequency = midiToFrequency(openMidi(string) + cents / 100)
  for (let time = 0; time < seconds; time += 0.02) state = hear(state, { frequency, time: from + time })
  return state
}

const silence = { frequency: null, time: 10 }

test('starts on the 6th string, waiting to hear it', () => {
  const start = startTuning(STANDARD_TUNING)
  expect(start.current).toBe(sixth)
  expect(verdictOn(start)).toBe('waiting')
})

test.each([
  [-20, 'a little low'],
  [20, 'a little high'],
  [-120, 'too low'],
  [120, 'too high'],
  [-500, 'far too low'],
  [700, 'far too high'],
])('a string %i cents out is %s', (cents, verdict) => {
  const state = play(startTuning(STANDARD_TUNING), sixth, cents)
  expect(verdictOn(state)).toBe(verdict)
  expect(state.cents).toBeCloseTo(cents)
  expect(state.current).toBe(sixth)
})

test('moves on once a string has held its note for half a second', () => {
  const almost = play(startTuning(STANDARD_TUNING), sixth, 3, 0.4)
  expect(verdictOn(almost)).toBe('holding')
  const tuned = play(almost, sixth, 3, 0.4, 0.4)
  expect(verdictOn(tuned)).toBe('in tune')
  expect(tuned).toMatchObject({ current: fifth, justTuned: sixth, tuned: [6], cents: null })
})

test('a peg turned past the note does not count', () => {
  let state = startTuning(STANDARD_TUNING)
  for (let cents = -60; cents <= 60; cents += 2) state = play(state, sixth, cents, 0.04, 1 + cents / 50)
  expect(state.tuned).toEqual([])
  expect(verdictOn(state)).toBe('too high')
})

test('a pause between plucks does not count towards holding the note', () => {
  const held = play(startTuning(STANDARD_TUNING), sixth, 0, 0.3)
  const again = play(hear(held, silence), sixth, 0, 0.3, 11)
  expect(again.tuned).toEqual([])
})

test('a string wavering at the edge of its note keeps one verdict', () => {
  const state = play(startTuning(STANDARD_TUNING), sixth, 4, 0.2)
  expect(verdictOn(play(state, sixth, 6, 0.1, 0.2))).toBe('holding')
  expect(verdictOn(play(state, sixth, 9, 0.1, 0.2))).toBe('a little high')
})

test('the string just tuned can ring on without being taken for the next one', () => {
  const tuned = play(startTuning(STANDARD_TUNING))
  expect(verdictOn(ring(tuned, sixth, 2, 2, 1))).toBe('in tune')
  expect(verdictOn(play(tuned, sixth, 8, 2, 1))).toBe('in tune')
  const next = play(tuned, fifth, -20, 0.2, 3)
  expect(verdictOn(next)).toBe('a little low')
  expect(next.justTuned).toBeNull()
})

test('a next string so slack that it is near the one just tuned is still told apart', () => {
  const tuned = play(startTuning(STANDARD_TUNING))
  expect(verdictOn(play(tuned, fifth, -450, 0.2, 1))).toBe('far too low')
})

test('a picked string is not judged by an older one ringing', () => {
  const picked = chooseString(play(startTuning(STANDARD_TUNING)), fifth!)
  expect(verdictOn(ring(picked, sixth, 0, 2, 1))).toBe('waiting')
  expect(verdictOn(play(picked, fifth, -20, 0.2, 3))).toBe('a little low')
})

test('picking the same string again forgets how long it was in tune', () => {
  const held = play(startTuning(STANDARD_TUNING), sixth, 0, 0.3)
  const again = chooseString(held, sixth!)
  expect(verdictOn(ring(again, sixth, 0, 1, 0.3))).toBe('waiting')
})

test('a string that an older one drowns out is never called too low', () => {
  // The listener hears either of these, in tune over a ringing 6th, as a low E.
  const start = startTuning(STANDARD_TUNING)
  expect(verdictOn(play(chooseString(start, first!), sixth))).toBe('drowned out')
  expect(verdictOn(play(chooseString(start, second!), sixth))).toBe('drowned out')
})

test('a string wavering between a little out and more keeps one verdict', () => {
  const state = play(startTuning(STANDARD_TUNING), sixth, -60)
  expect(verdictOn(ring(state, sixth, -48, 0.2, 1))).toBe('too low')
  expect(verdictOn(ring(state, sixth, -40, 0.2, 1))).toBe('a little low')
})

test('a string that stops before it is sure asks for another pluck', () => {
  const held = play(startTuning(STANDARD_TUNING), sixth, 0, 0.3)
  expect(verdictOn(hear(held, { frequency: null, time: 0.35 }))).toBe('holding')
  expect(verdictOn(hear(held, silence))).toBe('stopped too soon')
})

test('the needle stays put while the string fades, and one odd reading does not move it', () => {
  const low = play(startTuning(STANDARD_TUNING), sixth, -20)
  expect(hear(low, silence).cents).toBeCloseTo(-20)
  expect(hear(low, { frequency: 400, time: 2 }).cents).toBeCloseTo(-20)
})

test('the learner can pick a string, and the ones skipped come round again', () => {
  const picked = chooseString(startTuning(STANDARD_TUNING), first!)
  expect(play(picked)).toMatchObject({ tuned: [1], current: sixth })
})

test('picking a tuned string tunes it again', () => {
  const tuned = play(startTuning(STANDARD_TUNING))
  const again = chooseString(tuned, sixth!)
  expect(again).toMatchObject({ current: sixth, tuned: [] })
  expect(verdictOn(again)).toBe('waiting')
  expect(play(again, sixth, 0, 1, 1)).toMatchObject({ tuned: [6], current: fifth })
})

test('finishes once all six are in tune', () => {
  let state = startTuning(STANDARD_TUNING)
  for (let second = 0; second < 6; second++) state = play(state, state.current!, 0, 1, second)
  expect(state.current).toBeNull()
  expect(verdictOn(state)).toBe('finished')
  expect(play(state, fourth, 100)).toBe(state)
})

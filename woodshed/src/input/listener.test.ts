import { frequencyToMidi } from '../music/frequency'
import { createListener, type PitchReading } from './listener'
import type { NoteEvent } from './noteSource'
import { hiss, pluckedStrings, SAMPLE_RATE } from './testSounds'

const [B3, C4, D4, E4, F4, G4] = [59, 60, 62, 64, 65, 67]

function listen(sound: Float32Array) {
  const events: NoteEvent[] = []
  const readings: PitchReading[] = []
  const listener = createListener(
    SAMPLE_RATE,
    (event) => events.push(event),
    (reading) => readings.push(reading),
  )
  // In the size of piece the audio thread sends.
  for (let end = 128; end <= sound.length; end += 128) {
    listener.hear(sound.subarray(end - 128, end), end / SAMPLE_RATE)
  }
  const played = events.filter(({ type }) => type === 'on')
  return { events, readings, played, notes: played.map(({ midi }) => midi) }
}

/** One note every 0.7 seconds, each ringing on over the next unless stopped. */
function inTurn(notes: number[], { ring = true, detune = 0, loudness = 0.2 } = {}) {
  const plucks = notes.map((midi, i) => ({
    midi: midi + detune,
    at: 0.3 + i * 0.7,
    stopAt: ring ? undefined : 1 + i * 0.7,
    loudness,
  }))
  return pluckedStrings(notes.length * 0.7 + 0.5, plucks)
}

test('hears a note start within a fifth of a second, and stop', () => {
  const { events } = listen(pluckedStrings(1.5, [{ midi: E4, at: 0.3, stopAt: 1 }]))
  expect(events.map(({ type, midi }) => [type, midi])).toEqual([
    ['on', E4],
    ['off', E4],
  ])
  expect(events[0]!.time).toBeGreaterThan(0.3)
  expect(events[0]!.time).toBeLessThan(0.5)
  expect(events[1]!.time).toBeLessThan(1.5)
})

test('follows a tune on one string', () => {
  const tune = [E4, F4, E4, G4, F4, E4, G4, F4]
  expect(listen(inTurn(tune, { ring: false })).notes).toEqual(tune)
})

test('hears each new note while the last string still rings, and nothing nobody played', () => {
  for (const low of [B3, C4, D4]) {
    for (const high of [E4, F4, G4]) {
      expect(listen(inTurn([low, high])).notes).toEqual([low, high])
      expect(listen(inTurn([high, low])).notes).toEqual([high, low])
    }
  }
})

test('says nothing more while two strings ring and the learner thinks', () => {
  const sound = pluckedStrings(8, [
    { midi: B3, at: 0.3, sustain: 4 },
    { midi: F4, at: 1.3, sustain: 4 },
  ])
  expect(listen(sound).notes).toEqual([B3, F4])
})

test('a note lasts as long as it can be heard over an older string', () => {
  const sound = pluckedStrings(4, [
    { midi: B3, at: 0.3, sustain: 4 },
    { midi: E4, at: 1.3, sustain: 4 },
  ])
  const { events } = listen(sound)
  expect(events.map(({ type, midi }) => [type, midi])).toEqual([
    ['on', B3],
    ['off', B3],
    ['on', E4],
  ])
})

test('hears the same string plucked again', () => {
  expect(listen(inTurn([E4, E4, E4], { ring: false })).notes).toEqual([E4, E4, E4])
})

test('names the nearest note on a guitar that is out of tune', () => {
  const tune = [B3, E4, D4, G4]
  expect(listen(inTurn(tune, { detune: -0.35 })).notes).toEqual(tune)
  expect(listen(inTurn(tune, { detune: 0.35 })).notes).toEqual(tune)
})

test('a fading string is not heard as its overtone', () => {
  const sound = pluckedStrings(3, [{ midi: 40, at: 0.2 }])
  const overtone = pluckedStrings(3, [{ midi: 52, at: 0.2, loudness: 0.05 }])
  // The low tone dies at 1.5 seconds and leaves only the octave above it.
  const faded = sound.map((sample, i) => sample * Math.max(0, 1 - i / (1.5 * SAMPLE_RATE)) + overtone[i]!)
  expect(listen(faded).notes).toEqual([40])
})

test('tells a plucked note from a finger that came off a ringing string', () => {
  const lifted = pluckedStrings(2, [
    { midi: F4, at: 0.3, stopAt: 1, sustain: 4 },
    { midi: E4, at: 1, loudness: 0.1, sustain: 4 },
  ])
  const sameString = inTurn([F4, E4, G4, E4], { ring: false })
  const otherString = inTurn([F4, B3, G4, D4])
  expect(listen(lifted).played.map(({ midi, wasPlucked }) => [midi, wasPlucked])).toEqual([
    [F4, true],
    [E4, false],
  ])
  for (const plucked of [sameString, otherString]) {
    expect(listen(plucked).played.map(({ wasPlucked }) => wasPlucked)).toEqual([true, true, true, true])
  }
})

test('a louder pluck has more velocity', () => {
  const [soft] = listen(inTurn([E4], { loudness: 0.05 })).played
  const [hard] = listen(inTurn([E4], { loudness: 0.3 })).played
  expect(hard!.velocity).toBeGreaterThan(soft!.velocity * 2)
})

test('hears no notes in hiss', () => {
  expect(listen(hiss(3, 0.05)).notes).toEqual([])
})

test('reads the pitch of the newest string, not of two together or of an overtone', () => {
  const sound = pluckedStrings(4, [
    { midi: 40.1, at: 0, sustain: 4 },
    { midi: 44.8, at: 1, sustain: 4 },
  ])
  const pitches = listen(sound).readings.filter(({ frequency }) => frequency !== null)
  const near = (from: number, to: number, midi: number) =>
    pitches
      .filter(({ time }) => time > from && time < to)
      .map(({ frequency }) => Math.abs(frequencyToMidi(frequency!) - midi))
  for (const [from, to, midi] of [
    [0.3, 1, 40.1],
    [1.5, 4, 44.8],
  ] as const) {
    expect(near(from, to, midi).length).toBeGreaterThan(20)
    expect(Math.max(...near(from, to, midi))).toBeLessThan(0.1)
  }
})

test('gives the tuner a steady reading of how far off a string is', () => {
  const { readings } = listen(pluckedStrings(1.5, [{ midi: 44.8, at: 0 }]))
  const pitches = readings
    .filter(({ time }) => time > 0.3)
    .map(({ frequency }) => frequencyToMidi(frequency!))
  expect(pitches.length).toBeGreaterThan(50)
  for (const pitch of pitches) expect(Math.abs(pitch - 44.8)).toBeLessThan(0.03)
})

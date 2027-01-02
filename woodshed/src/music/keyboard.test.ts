import { highestStart, LOWEST_START, MIDDLE_C, moveStart, pianoKeys, wherePianoKey } from './keyboard'
import { pitchId } from './pitch'

const ids = (start: number, whiteKeys: number) =>
  pianoKeys(start, whiteKeys).map(({ pitch }) => pitchId(pitch))

test('an octave has black keys everywhere but after E and B', () => {
  expect(ids(MIDDLE_C, 8).join(' ')).toBe('C4 C#4 D4 D#4 E4 F4 F#4 G4 G#4 A4 A#4 B4 C5')
})

test('ends on a white key', () => {
  expect(ids(MIDDLE_C, 10).at(-1)).toBe('E5')
  expect(ids(MIDDLE_C, 15).at(-1)).toBe('C6')
})

test('a black key sits after the white key it is named for', () => {
  const fSharp = pianoKeys(MIDDLE_C, 8).find(({ pitch }) => pitchId(pitch) === 'F#4')
  expect(fSharp).toMatchObject({ isBlack: true, whiteKeysBefore: 4 })
})

test.each([
  [15, 'C2', 'C6'],
  [10, 'C2', 'E6'],
  [8, 'C2', 'C6'],
])('with %i white keys it reaches from %s to %s', (whiteKeys, lowest, highest) => {
  expect(ids(LOWEST_START, whiteKeys)[0]).toBe(lowest)
  expect(ids(highestStart(whiteKeys), whiteKeys).at(-1)).toBe(highest)
})

test('moves an octave at a time and stops at both ends', () => {
  expect(moveStart(MIDDLE_C, -1, 15)).toBe(48)
  expect(moveStart(MIDDLE_C, 1, 15)).toBe(MIDDLE_C)
  expect(moveStart(MIDDLE_C, 1, 8)).toBe(72)
  expect(moveStart(LOWEST_START, -1, 8)).toBe(LOWEST_START)
})

test.each([
  [60, 'the first C'],
  [62, 'one white key right of the first C'],
  [71, 'six white keys right of the first C'],
  [76, 'two white keys right of the second C'],
  [78, 'the black key just right of the second F'],
  [84, 'the third C'],
])('says where key %i is', (midi, where) => {
  expect(wherePianoKey(midi, pianoKeys(MIDDLE_C, 15))).toBe(where)
})

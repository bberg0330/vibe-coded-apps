import { fromMidi, parsePitch, pitchId, pitchName, spokenList, spokenName, toMidi } from './pitch'

test.each([
  ['C4', 60],
  ['A4', 69],
  ['E2', 40],
  ['F#4', 66],
  ['Gb4', 66],
  ['C-1', 0],
])('%s is MIDI %i', (text, midi) => {
  expect(toMidi(parsePitch(text))).toBe(midi)
})

test('the octave follows the letter, not the sound', () => {
  expect(toMidi(parsePitch('B#3'))).toBe(toMidi(parsePitch('C4')))
  expect(toMidi(parsePitch('Cb4'))).toBe(toMidi(parsePitch('B3')))
})

test('every MIDI number survives a round trip in both spellings', () => {
  for (let midi = 0; midi < 140; midi++) {
    expect(toMidi(fromMidi(midi, 'sharps'))).toBe(midi)
    expect(toMidi(fromMidi(midi, 'flats'))).toBe(midi)
  }
})

test('spells black keys as asked', () => {
  expect(pitchId(fromMidi(66))).toBe('F#4')
  expect(pitchId(fromMidi(66, 'flats'))).toBe('Gb4')
})

test('ids read back as the same pitch', () => {
  for (const id of ['E5', 'F#4', 'Bb3', 'A-1', 'C10']) expect(pitchId(parsePitch(id))).toBe(id)
})

test('names use real music symbols and leave out the octave', () => {
  expect(['E5', 'F#4', 'Bb3'].map((id) => pitchName(parsePitch(id)))).toEqual(['E', 'F♯', 'B♭'])
})

test.each(['', 'H4', 'e5', 'E', 'F##4', 'E5 '])('rejects %j', (text) => {
  expect(() => parsePitch(text)).toThrow('Not a pitch')
})

test('says signs in words', () => {
  expect(['E4', 'F#4', 'Bb3'].map((text) => spokenName(parsePitch(text)))).toEqual(['E', 'F sharp', 'B flat'])
})

test('lists several notes the way they are said', () => {
  const list = (notes: string) => spokenList(notes.split(' ').map(parsePitch))
  expect([list('E5'), list('E5 G5'), list('E5 F#5 G5')]).toEqual(['E', 'E and G', 'E, F sharp and G'])
})

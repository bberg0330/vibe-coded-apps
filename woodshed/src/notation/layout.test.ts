import { parsePitch } from '../music/pitch'
import { layOut, type Frame } from './layout'
import type { Score, StaffNote } from './score'

const IPAD: Frame = {
  widthPx: 1100,
  heightPx: 370,
  spacePx: 34,
  labelPx: 38,
  paddingPx: 34,
  isEdgeToEdge: false,
}
const PHONE: Frame = {
  widthPx: 844,
  heightPx: 204,
  spacePx: 23,
  labelPx: 30,
  paddingPx: 48,
  isEdgeToEdge: true,
}

const note = (pitch: string, rest: Partial<StaffNote> = {}): StaffNote => ({
  pitch: parsePitch(pitch),
  ...rest,
})
const treble = (...measures: StaffNote[][]): Score => ({ clef: 'treble', measures })

test('puts a barline halfway between two measures, and at both ends of the staff', () => {
  const { barlines, notes } = layOut(treble([note('E5'), note('F5')], [note('G5'), note('E5')]), IPAD)
  expect(barlines).toHaveLength(3)
  expect(barlines[0]).toBe(34)
  expect(barlines[1]).toBeCloseTo((notes[1]!.x + notes[2]!.x) / 2)
  expect(barlines[2]).toBe(1066)
})

test('runs from edge to edge with no ends, and keeps the clef and notes off the edges', () => {
  const layout = layOut(treble([note('E5')], [note('F5')]), PHONE)
  expect([layout.lineStart, layout.lineEnd]).toEqual([0, 844])
  expect(layout.barlines).toHaveLength(1)
  expect(layout.clefLeft).toBeGreaterThan(48)
  expect(layout.notes[1]!.x).toBeLessThan(844 - 48)
  expect(layout.column).toMatchObject({ top: 0, height: 204 })
})

test('keeps the size asked for when everything fits', () => {
  expect(layOut(treble([note('E5', { mark: 'current' })]), IPAD).space).toBe(34)
})

test('shrinks the music to fit many notes across', () => {
  const sixteen = Array.from({ length: 16 }, () => note('F#5'))
  const { space, notes } = layOut(treble(sixteen), { ...IPAD, widthPx: 600 })
  expect(space).toBeLessThan(34)
  expect(notes[1]!.x - notes[0]!.x).toBeGreaterThanOrEqual(2.5 * space - 0.001)
})

test.each(['E3', 'E6'])('fits %s, its mark and its name inside the paper', (pitch) => {
  const frame = { ...IPAD, heightPx: 200 }
  const layout = layOut(treble([note(pitch, { mark: 'right', label: 'E' })]), frame)
  expect(layout.markRow - 0.4 * layout.space).toBeGreaterThan(0)
  expect(layout.labelMiddle + frame.labelPx / 2).toBeLessThan(200)
})

test('lifts the marks above a note that would touch them', () => {
  const markHeight = (pitch: string) => {
    const { top, markRow, space } = layOut(treble([note(pitch, { mark: 'right' })]), IPAD)
    return (top - markRow) / space
  }
  expect(markHeight('E5')).toBeCloseTo(1.72)
  // E6 sits three spaces above the top line, and its head half a space more.
  expect(markHeight('E6')).toBeGreaterThan(3.5)
})

test('puts the cross at the height of the note that was played, beside the one asked for', () => {
  const { notes, top, space } = layOut(
    treble([note('E5', { mark: 'current', playedInstead: parsePitch('F5') })]),
    IPAD,
  )
  expect(notes[0]!.wrong!.y).toBeCloseTo(top)
  expect(notes[0]!.wrong!.x).toBeGreaterThan(notes[0]!.x + 0.59 * space)
})

test('places the cross by the clef', () => {
  const { notes, top } = layOut(
    { clef: 'bass', measures: [[note('G3', { mark: 'current', playedInstead: parsePitch('A3') })]] },
    IPAD,
  )
  expect(notes[0]!.wrong!.y).toBeCloseTo(top)
})

test('leaves out a cross that would land outside the paper', () => {
  const { notes } = layOut(treble([note('E5', { mark: 'current', playedInstead: parsePitch('E2') })]), IPAD)
  expect(notes[0]!.wrong).toBeNull()
})

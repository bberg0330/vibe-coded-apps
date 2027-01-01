import { parsePitch } from '../music/pitch'
import { layOut, type Frame } from './layout'
import type { GrandStaffNote, Score, StaffNote } from './score'

const IPAD: Frame = {
  widthPx: 1100,
  heightPx: 370,
  spacePx: 34,
  labelPx: 38,
  handsPx: 46,
  paddingPx: 34,
  paddingBottomPx: 0,
  isEdgeToEdge: false,
}
const PHONE: Frame = {
  widthPx: 844,
  heightPx: 204,
  spacePx: 23,
  labelPx: 30,
  handsPx: 46,
  paddingPx: 48,
  paddingBottomPx: 0,
  isEdgeToEdge: true,
}

const note = (pitch: string, rest: Partial<StaffNote> = {}): StaffNote => ({
  pitch: parsePitch(pitch),
  ...rest,
})
const treble = (...measures: StaffNote[][]): Score => ({ staff: 'treble', measures })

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
  expect(notes[1]!.x - notes[0]!.x).toBeGreaterThanOrEqual(3.4 * space - 0.001)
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
    { staff: 'bass', measures: [[note('G3', { mark: 'current', playedInstead: parsePitch('A3') })]] },
    IPAD,
  )
  expect(notes[0]!.wrong!.y).toBeCloseTo(top)
})

test('stops a cross at the edge of the paper when the note played is far away', () => {
  const crossFor = (played: string) =>
    layOut(treble([note('F5', { mark: 'current', playedInstead: parsePitch(played) })]), PHONE).notes[0]!
      .wrong!
  expect(crossFor('E3').y).toBeCloseTo(204 - 23 / 2)
  expect(crossFor('E6').y).toBeCloseTo(23 / 2)
})

test('leaves room for a sign between a cross and the next note', () => {
  const measure = [
    note('G5', { mark: 'current', playedInstead: parsePitch('E5') }),
    note('F#5'),
    note('E5'),
    note('D5'),
  ]
  const { notes, space } = layOut(treble(measure), {
    ...IPAD,
    widthPx: 358,
    heightPx: 260,
    spacePx: 23,
    paddingPx: 16,
  })
  // The cross and the sign reach about 0.36 and 1.9 spaces from the middle of theirs.
  expect(notes[1]!.x - 1.9 * space).toBeGreaterThan(notes[0]!.wrong!.x + 0.36 * space)
})

test('shrinks the music to fit the signs on the highest and lowest notes', () => {
  const { space, top } = layOut(treble([note('E#3'), note('Eb6')]), { ...IPAD, heightPx: 200 })
  // E3 sits 7.5 spaces below the top line, and E6 three above it.
  expect(top + (7.5 + 1.4) * space).toBeLessThan(200)
  expect(top - (3 + 1.8) * space).toBeGreaterThan(0)
})

test('highlights the name along with the current note', () => {
  const { column, labelMiddle } = layOut(treble([note('E3', { mark: 'current', label: 'E' })]), IPAD)
  expect(column.top + column.height).toBeGreaterThanOrEqual(labelMiddle + 38 / 2)
})

describe('a grand staff', () => {
  const GRAND: Frame = { ...IPAD, heightPx: 410, spacePx: 23, paddingPx: 32 }
  const on = (staff: GrandStaffNote['staff'], pitch: string, rest?: Partial<StaffNote>): GrandStaffNote => ({
    ...note(pitch, rest),
    staff,
  })
  const grand = (...measures: GrandStaffNote[][]): Score => ({ staff: 'grand', measures })
  /** Spaces below the top line of the music, for a place in pixels. */
  const spacesDown = ({ top, space }: { top: number; space: number }, y: number) => (y - top) / space

  test('puts the bass staff five spaces below the treble, joined by a brace on its left', () => {
    const layout = layOut(grand([on('treble', 'C4')], [on('bass', 'C4')]), GRAND)
    expect(layout.staffs.map(({ clef }) => clef)).toEqual(['treble', 'bass'])
    expect(layout.staffs.map(({ top }) => spacesDown(layout, top))).toEqual([0, expect.closeTo(9)])
    expect(layout.brace!.left).toBe(32)
    expect(layout.brace!.left + layout.brace!.width).toBeLessThan(layout.lineStart)
    expect(layout.barlines[0]).toBe(layout.lineStart)
    expect(layout.barlines).toHaveLength(3)
  })

  test('starts at its brace even when the lines run off the paper', () => {
    const layout = layOut(grand([on('treble', 'C4')], [on('bass', 'A3')]), { ...GRAND, isEdgeToEdge: true })
    expect(layout.lineStart).toBeGreaterThan(32)
    expect(layout.lineEnd).toBe(1100)
    expect(layout.barlines).toEqual([layout.lineStart, expect.any(Number)])
  })

  test.each([
    ['bass', 'A3', 'G3', 9.5],
    // F4 is halfway between the staffs, and G4 is on the second line of the treble.
    ['bass', 'A3', 'F4', 6.5],
    ['bass', 'A3', 'G4', 3],
    ['treble', 'E4', 'A3', 6],
    ['treble', 'E4', 'F3', 10],
  ] as const)(
    'asked for %s %s and given %s, puts the cross where it reads right',
    (staff, asked, played, y) => {
      const score = grand([on(staff, asked, { mark: 'current', playedInstead: parsePitch(played) })])
      const layout = layOut(score, GRAND)
      expect(spacesDown(layout, layout.notes[0]!.wrong!.y)).toBeCloseTo(y)
    },
  )

  test('runs the highlight through both staffs', () => {
    const layout = layOut(grand([on('treble', 'C4', { mark: 'current' })]), GRAND)
    expect(layout.column.top).toBeLessThan(layout.top)
    expect(layout.column.top + layout.column.height).toBeGreaterThan(layout.top + 13 * layout.space)
  })

  test('prints both names of middle C between the staffs, without shrinking the music', () => {
    const layout = layOut(
      grand([on('treble', 'C4', { label: 'C' }), on('bass', 'C4', { label: 'C' })]),
      GRAND,
    )
    expect(spacesDown(layout, layout.labelMiddle)).toBeCloseTo(6.5)
    expect(layout.space).toBe(23)
  })

  test('makes room on the left for the names of the hands', () => {
    const measures = [[on('treble', 'C4')]]
    expect(layOut({ staff: 'grand', measures }, GRAND).hands).toEqual([])
    const named = layOut({ staff: 'grand', measures, showsHands: true }, GRAND)
    expect(named.hands.map(({ name, left }) => [name, left])).toEqual([
      ['Right', 32],
      ['Left', 32],
    ])
    expect(named.hands.map(({ middle }) => spacesDown(named, middle))).toEqual([2, expect.closeTo(11)])
    expect(named.brace!.left).toBe(32 + 46)
  })

  test('repeats a sign on the other staff, which the first one does not reach', () => {
    const measure = [on('treble', 'F#4'), on('bass', 'F#4'), on('treble', 'F#4')]
    expect(layOut(grand(measure), GRAND).notes.map(({ sign }) => sign)).toEqual(['#', '#', null])
  })

  test('keeps the lowest stem out of the padding at the bottom', () => {
    const score = grand([on('bass', 'D3', { mark: 'current' })])
    const { top, space } = layOut(score, { ...GRAND, heightPx: 280, paddingBottomPx: 21 })
    // D3 is on the middle line of the bass staff, and its stem hangs 3.5 spaces below.
    expect(top + (11 + 3.5) * space).toBeLessThan(280 - 21)
    expect(top - 2.04 * space).toBeGreaterThan(0)
  })
})

describe('room for notes that may come', () => {
  const room = ['C4', 'C#4', 'D#6', 'E6'].map((pitch) => note(pitch))
  const frame = { ...PHONE, heightPx: 140, spacePx: 14 }

  test('keeps the staff where it is, whichever of them is shown', () => {
    const places = [[], [note('C#4')], [note('G4')], [note('E6')]].map((measure) => {
      const { space, top } = layOut({ staff: 'treble', measures: [measure], room }, frame)
      return [space, top]
    })
    expect(new Set(places.map(String)).size).toBe(1)
  })

  test('fits the lowest and highest of them, with their signs', () => {
    const { space, top } = layOut({ staff: 'treble', measures: [[]], room }, frame)
    // C4 is five spaces below the top line, and D#6 two and a half above it.
    expect(top + (5 + 1.4) * space).toBeLessThan(140)
    expect(top - (2.5 + 1.4) * space).toBeGreaterThan(0)
  })

  test('counts on both staffs of a grand staff', () => {
    const grandRoom = [
      { ...note('C#2'), staff: 'bass' as const },
      { ...note('C6'), staff: 'treble' as const },
    ]
    const grandFrame = { ...IPAD, widthPx: 652, heightPx: 462, spacePx: 23, paddingPx: 32 }
    const { space, top } = layOut({ staff: 'grand', measures: [[]], room: grandRoom }, grandFrame)
    expect(space).toBe(23)
    expect(top + (9 + 6 + 1.4) * space).toBeLessThan(462)
  })
})

test('an empty staff has its lines and clef, and no notes', () => {
  const layout = layOut(treble([]), IPAD)
  expect(layout.notes).toEqual([])
  expect(layout.space).toBe(34)
  expect(layout.lineEnd).toBe(1066)
})

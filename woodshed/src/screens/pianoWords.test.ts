import { aboutKey, allNames, pianoStaff } from './pianoWords'

const [E3, C4, F4, AS4] = [52, 60, 65, 70]

test('explains middle C and black keys, and leaves other white keys alone', () => {
  expect(aboutKey(C4)).toBe('Middle C')
  expect(aboutKey(AS4)).toBe('A sharp: the black key just right of A. Also called B flat.')
  expect(aboutKey(F4)).toBeNull()
})

test('gives a black key both its names', () => {
  expect([C4, F4, AS4].map(allNames)).toEqual(['Middle C', 'F', 'A sharp or B flat'])
})

test('a grand staff writes middle C and up on the treble staff', () => {
  const clefOf = (midi: number) => pianoStaff(midi, C4, 15, true).label
  expect([E3, C4].map(clefOf)).toEqual(['E on the bass staff', 'Middle C on the treble staff'])
})

test('a single staff leaves the same room whatever is played on it', () => {
  const rooms = [null, C4, AS4].map((midi) => pianoStaff(midi, C4, 8, false).score.room)
  expect(rooms[0]).toHaveLength(25)
  expect(rooms[1]).toEqual(rooms[0])
  expect(rooms[2]).toEqual(rooms[0])
})

import { easiestPlace } from './fretboard'
import { parsePitch } from './pitch'
import { STANDARD_TUNING } from './tuning'

const placeOf = (written: string) => {
  const place = easiestPlace(parsePitch(written), STANDARD_TUNING)
  return place && [place.string.number, place.fret]
}

test('finds written notes at the low frets', () => {
  expect(placeOf('E5')).toEqual([1, 0])
  expect(placeOf('F5')).toEqual([1, 1])
  expect(placeOf('G5')).toEqual([1, 3])
  expect(placeOf('C5')).toEqual([2, 1])
  expect(placeOf('E3')).toEqual([6, 0])
})

test('has no place for a note below the thickest string', () => {
  expect(placeOf('D3')).toBeNull()
})

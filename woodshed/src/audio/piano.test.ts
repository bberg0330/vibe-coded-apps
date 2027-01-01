import { existsSync } from 'node:fs'
import { PIANO_RECORDINGS } from './piano'

test('every recording the piano asks for is in the app', () => {
  expect(PIANO_RECORDINGS.map(({ url }) => url)).toContain('/sounds/piano/Ds4.mp3')
  const missing = PIANO_RECORDINGS.filter(({ url }) => !existsSync(`public${url}`))
  expect(missing).toEqual([])
})

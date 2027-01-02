import { existsSync } from 'node:fs'
import { GUITAR_RECORDINGS } from './guitar'

test('has a recording of every open string, so that none is shifted', () => {
  expect(GUITAR_RECORDINGS.map(({ midi }) => midi)).toEqual([40, 45, 50, 55, 59, 64])
  const missing = GUITAR_RECORDINGS.filter(({ url }) => !existsSync(`public${url}`))
  expect(missing).toEqual([])
})

import { playWhenSilenced } from './session'

test('plays when silenced only until told otherwise', () => {
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  const stop = playWhenSilenced()
  expect(audioSession.type).toBe('playback')
  stop()
  expect(audioSession.type).toBe('auto')
  vi.unstubAllGlobals()
})

test('does nothing in a browser without audio sessions', () => {
  expect(() => playWhenSilenced()()).not.toThrow()
})

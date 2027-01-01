import { fireEvent } from '@testing-library/react'
import { COMPUTER_LETTERS, listenToComputerKeyboard } from './computerKeyboard'

const heard = { onPress: vi.fn(), onLift: vi.fn(), onMove: vi.fn(), onLost: vi.fn() }
let stop: () => void

beforeEach(() => {
  vi.clearAllMocks()
  stop = listenToComputerKeyboard(heard)
  return () => stop()
})

test('the middle row is the white keys and the row above the black ones', () => {
  for (const code of ['KeyA', 'KeyW', 'KeyK', 'Quote', 'KeyQ']) fireEvent.keyDown(window, { code })
  expect(heard.onPress.mock.calls).toEqual([
    ['KeyA', 0],
    ['KeyW', 1],
    ['KeyK', 12],
    ['Quote', 17],
  ])
  expect(COMPUTER_LETTERS[12]).toBe('K')
})

test('Z and X move an octave', () => {
  fireEvent.keyDown(window, { code: 'KeyZ' })
  fireEvent.keyDown(window, { code: 'KeyX' })
  expect(heard.onMove.mock.calls).toEqual([[-1], [1]])
  expect(heard.onPress).not.toHaveBeenCalled()
})

test('a held key plays once, and lifts', () => {
  fireEvent.keyDown(window, { code: 'KeyA' })
  fireEvent.keyDown(window, { code: 'KeyA', repeat: true })
  expect(heard.onPress).toHaveBeenCalledOnce()
  fireEvent.keyUp(window, { code: 'KeyA', key: 'a' })
  expect(heard.onLift).toHaveBeenCalledWith('KeyA')
})

test('leaves shortcuts to the browser', () => {
  expect(fireEvent.keyDown(window, { code: 'KeyW', metaKey: true })).toBe(true)
  expect(heard.onPress).not.toHaveBeenCalled()
  // Keys the piano uses go no further.
  expect(fireEvent.keyDown(window, { code: 'Quote' })).toBe(false)
})

test('lets go of everything when it can no longer tell', () => {
  fireEvent.keyUp(window, { code: 'MetaLeft', key: 'Meta' })
  fireEvent.blur(window)
  expect(heard.onLost).toHaveBeenCalledTimes(2)
})

test('stops listening', () => {
  stop()
  fireEvent.keyDown(window, { code: 'KeyA' })
  expect(heard.onPress).not.toHaveBeenCalled()
})

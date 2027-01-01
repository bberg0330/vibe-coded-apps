import { createFingers } from './fingers'

function setUp() {
  const fingers = createFingers(() => 7)
  const notes: string[] = []
  fingers.onNote(({ type, midi }) => notes.push(`${type} ${midi}`))
  return { fingers, notes }
}

test('a note lasts as long as its key is held, and several can', () => {
  const { fingers, notes } = setUp()
  fingers.press(1, 60, 'screen')
  fingers.press(2, 64, 'screen')
  fingers.lift(1)
  fingers.lift(2)
  fingers.lift(2)
  expect(notes).toEqual(['on 60', 'on 64', 'off 60', 'off 64'])
})

test('a finger that slides plays each key it reaches, once', () => {
  const { fingers, notes } = setUp()
  for (const midi of [60, 60, 61, 61, 62]) fingers.press(1, midi, 'screen')
  expect(notes).toEqual(['on 60', 'off 60', 'on 61', 'off 61', 'on 62'])
})

test('a key held twice sounds once, until both let go', () => {
  const { fingers, notes } = setUp()
  fingers.press(1, 60, 'screen')
  fingers.press('KeyA', 60, 'computer keyboard')
  fingers.lift(1)
  expect(notes).toEqual(['on 60'])
  fingers.lift('KeyA')
  expect(notes).toEqual(['on 60', 'off 60'])
})

test('says when and how a note was played, and lets go of everything on closing', () => {
  const fingers = createFingers(() => 7)
  const listener = vi.fn()
  fingers.onNote(listener)
  fingers.press('KeyA', 60, 'computer keyboard')
  expect(listener).toHaveBeenLastCalledWith({
    type: 'on',
    midi: 60,
    velocity: 1,
    time: 7,
    source: 'computer keyboard',
  })
  fingers.press(1, 62, 'screen')
  fingers.close()
  expect(listener.mock.calls.slice(-2).map(([{ type, midi }]) => [type, midi])).toEqual([
    ['off', 60],
    ['off', 62],
  ])
})

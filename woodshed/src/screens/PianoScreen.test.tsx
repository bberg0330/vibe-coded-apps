import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Instrument } from '../audio/instrument'
import { PORTRAIT_PHONE, PRECISE_POINTER, SIDEWAYS_PHONE } from '../hooks/useMediaQuery'
import { PianoScreen } from './PianoScreen'

const stop = vi.fn()
const piano = vi.hoisted(() => ({ load: vi.fn<Instrument['load']>(), play: vi.fn<Instrument['play']>() }))
vi.mock('../audio/piano', () => ({ piano: () => piano }))
vi.mock('../audio/context', () => ({ audioContext: () => ({ currentTime: 0 }), wakeAudio: vi.fn() }))
// VexFlow can't draw in jsdom.
vi.mock('../components/Staff', () => ({ Staff: ({ label }: { label: string }) => <p>{label}</p> }))

const [C3, C4, E4, F4, FS4, C5] = [48, 60, 64, 65, 66, 72]
const onBack = vi.fn()
const keyOf = (midi: number) => document.querySelector<HTMLElement>(`[data-midi="${midi}"]`)
const button = (name: string) => screen.getByRole('button', { name })
const heading = () => screen.getByRole('heading')

const pianoKeys = () => screen.getByRole('group', { name: 'Piano' })

const press = (midi: number, pointerId = 1) => fireEvent.pointerDown(keyOf(midi)!, { pointerId, button: 0 })

/** Moves a finger to a key, or off the piano. */
function slide(midi: number | null) {
  document.elementFromPoint = () => (midi === null ? document.body : keyOf(midi))
  fireEvent.pointerMove(pianoKeys(), { pointerId: 1 })
}
const lift = (pointerId = 1) => fireEvent.pointerUp(pianoKeys(), { pointerId })

let matching: string[] = []
const mediaQueries = new EventTarget()

async function open(...queries: string[]) {
  matching = queries
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: matching.includes(query),
        addEventListener: mediaQueries.addEventListener.bind(mediaQueries),
        removeEventListener: mediaQueries.removeEventListener.bind(mediaQueries),
      }) as unknown as MediaQueryList,
  )
  const view = render(<PianoScreen onBack={onBack} />)
  await act(async () => {})
  return view
}

/** Turns the phone, or changes the window's size. */
async function change(...queries: string[]) {
  matching = queries
  await act(async () => void mediaQueries.dispatchEvent(new Event('change')))
}

beforeEach(() => {
  vi.clearAllMocks()
  piano.load.mockResolvedValue()
  piano.play.mockReturnValue({ end: 10, stop })
  const captured = new Set<number>()
  // The browser lets go by itself when a finger lifts.
  document.addEventListener('pointerup', ({ pointerId }) => captured.delete(pointerId))
  HTMLElement.prototype.setPointerCapture = (id) => void captured.add(id)
  HTMLElement.prototype.hasPointerCapture = (id) => captured.has(id)
  return () => vi.restoreAllMocks()
})

test('opens on middle C and invites the first key', async () => {
  await open(PRECISE_POINTER)
  expect(heading()).toHaveTextContent('Press any key')
  expect(screen.getByText(/Start with the letter A/)).toBeInTheDocument()
  expect(screen.getByText('An empty staff')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /^(Middle )?[A-G]$/ })).toHaveLength(15)
  expect(button('Middle C')).toHaveTextContent('MiddleC')
  expect(piano.load).toHaveBeenCalledWith(C4, 84)
})

test('a key sounds while it is held, and its name and place stay to be read', async () => {
  await open()
  press(F4)
  expect(piano.play).toHaveBeenCalledWith(F4)
  expect(keyOf(F4)).toHaveTextContent('F')
  expect(stop).not.toHaveBeenCalled()
  lift()
  expect(stop).toHaveBeenCalledOnce()
  expect(keyOf(F4)).toHaveTextContent('')
  expect(heading()).toHaveAccessibleName('F')
  expect(screen.getByText('F on the treble staff')).toBeInTheDocument()
})

test('explains a black key and its two names', async () => {
  await open()
  press(FS4)
  expect(heading()).toHaveAccessibleName('F sharp')
  expect(screen.getByText('F sharp: the black key just right of F. Also called G flat.')).toBeInTheDocument()
})

test('a sliding finger plays each key, and stops off the piano', async () => {
  await open()
  press(E4)
  slide(F4)
  slide(F4)
  expect(piano.play.mock.calls.flat()).toEqual([E4, F4])
  slide(null)
  expect(stop).toHaveBeenCalledTimes(2)
  lift()
  slide(E4)
  expect(piano.play).toHaveBeenCalledTimes(2)
})

test('several keys can be held at once', async () => {
  await open()
  press(C4, 1)
  press(E4, 2)
  lift(1)
  expect(stop).toHaveBeenCalledOnce()
  expect(keyOf(E4)).toHaveTextContent('E')
})

test('a key pressed without a finger or mouse plays for a moment, each time', async () => {
  vi.useFakeTimers()
  await open()
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
  fireEvent.click(keyOf(FS4)!, { detail: 1 })
  expect(piano.play).not.toHaveBeenCalled()
  fireEvent.click(keyOf(FS4)!, { detail: 0 })
  wait(300)
  fireEvent.click(keyOf(FS4)!, { detail: 0 })
  expect(piano.play.mock.calls.flat()).toEqual([FS4, FS4])
  expect(stop).toHaveBeenCalledOnce()
  wait(300)
  expect(stop).toHaveBeenCalledOnce()
  wait(200)
  expect(stop).toHaveBeenCalledTimes(2)
  // A held Enter would click over and over.
  expect(fireEvent.keyDown(keyOf(FS4)!, { key: 'Enter' })).toBe(true)
  expect(fireEvent.keyDown(keyOf(FS4)!, { key: 'Enter', repeat: true })).toBe(false)
  vi.useRealTimers()
})

test('plays from the computer’s keyboard, then prints its letters on the keys', async () => {
  await open(PRECISE_POINTER)
  expect(keyOf(C5)).toHaveTextContent('C')
  fireEvent.keyDown(window, { code: 'KeyA' })
  expect(piano.play).toHaveBeenCalledWith(C4)
  expect(keyOf(C5)).toHaveTextContent('KC')
  expect(screen.getByText(/Boxed letters are keys on your computer/)).toBeInTheDocument()
  fireEvent.keyUp(window, { code: 'KeyA', key: 'a' })
  expect(stop).toHaveBeenCalledOnce()
  fireEvent.keyDown(window, { code: 'KeyZ' })
  fireEvent.keyDown(window, { code: 'KeyA' })
  expect(piano.play).toHaveBeenLastCalledWith(C3)
})

test('moves an octave at a time, as far as the piano goes', async () => {
  await open()
  expect(button('Higher')).toBeDisabled()
  fireEvent.click(button('Lower'))
  expect(piano.load).toHaveBeenLastCalledWith(C3, 72)
  fireEvent.click(button('Lower'))
  expect(button('Lower')).toBeDisabled()
  expect(button('Higher')).toBeEnabled()
})

test('a phone shows the staff for where the piano is, and keeps the last note readable', async () => {
  await open(SIDEWAYS_PHONE)
  press(FS4)
  lift()
  expect(heading()).toHaveTextContent('F sharp or G flat')
  fireEvent.click(button('Lower'))
  expect(screen.getByText('F sharp on the treble staff')).toBeInTheDocument()
  press(C4)
  expect(screen.getByText('Middle C on the bass staff')).toBeInTheDocument()
})

test('has fewer keys on a phone, and reaches as high', async () => {
  await open(PORTRAIT_PHONE)
  fireEvent.click(button('Higher'))
  expect(piano.load).toHaveBeenLastCalledWith(72, 84)
  expect(button('Higher')).toBeDisabled()
})

test('keys work before the sound has loaded, and it says so once one is pressed', async () => {
  let finish = () => {}
  piano.load.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  piano.play.mockReturnValue(null)
  await open()
  expect(screen.queryByText(/loading/)).not.toBeInTheDocument()
  press(F4)
  lift()
  expect(heading()).toHaveAccessibleName('F')
  expect(screen.getByRole('status')).toHaveTextContent('The piano sound is loading.')
  await act(async () => finish())
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test.each([
  ['a Mac or iPad', '', 'The piano sound didn’t load.'],
  ['a phone held sideways', SIDEWAYS_PHONE, 'No sound'],
  ['a phone held upright', PORTRAIT_PHONE, 'The piano sound didn’t load.'],
])('on %s it says when the sound fails, and tries again', async (_, query, words) => {
  piano.load.mockRejectedValueOnce(new Error('offline'))
  await open(query)
  expect(screen.getByRole('status')).toHaveTextContent(words)
  await act(async () => void fireEvent.click(button('Try again')))
  expect(piano.load).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('leaving stops what is still sounding', async () => {
  const { unmount } = await open()
  press(F4)
  unmount()
  expect(stop).toHaveBeenCalledOnce()
})

test('computer keys past the end of the piano do nothing, and ones the browser loses are let go', async () => {
  await open(PORTRAIT_PHONE)
  fireEvent.keyDown(window, { code: 'KeyL' })
  expect(piano.play).not.toHaveBeenCalled()
  fireEvent.keyDown(window, { code: 'KeyA' })
  fireEvent.blur(window)
  expect(stop).toHaveBeenCalledOnce()
})

test('a piano that grows at the top of its reach moves down to fit', async () => {
  await open(PORTRAIT_PHONE)
  fireEvent.click(button('Higher'))
  await change()
  expect(piano.load).toHaveBeenLastCalledWith(C4, 84)
  expect(screen.getAllByRole('button', { name: /^(Middle )?[A-G]$/ })).toHaveLength(15)
})

test('plays when the phone is silenced, only while it is open', async () => {
  const audioSession = { type: 'auto' }
  Object.defineProperty(navigator, 'audioSession', { value: audioSession, configurable: true })
  const { unmount } = await open()
  expect(audioSession.type).toBe('playback')
  unmount()
  expect(audioSession.type).toBe('auto')
  Reflect.deleteProperty(navigator, 'audioSession')
})

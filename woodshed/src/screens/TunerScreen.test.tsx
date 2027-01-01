import { act, fireEvent, render, screen } from '@testing-library/react'
import type { PitchReading } from '../input/listener'
import type { NoteEvent } from '../input/noteSource'
import { MicrophoneError, openMicrophone } from '../input/microphone'
import { midiToFrequency } from '../music/frequency'
import { TunerScreen } from './TunerScreen'

vi.mock('../audio/context', () => ({ audioContext: () => ({ currentTime: now }) }))
vi.mock('../audio/guitar', () => ({ guitar: () => ({ load, play }) }))
vi.mock('../input/microphone', async (original) => ({
  ...(await original<typeof import('../input/microphone')>()),
  openMicrophone: vi.fn(),
}))

const [E2, A2, D3, G3, B3, E4] = [40, 45, 50, 55, 59, 64]
const close = vi.fn()
const stopSound = vi.fn()
const load = vi.fn()
const play = vi.fn(() => ({ end: now + 2.5, stop: stopSound }))
let now = 0
let hear: (reading: PitchReading) => void
let noteOn: (event: NoteEvent) => void
let unplug: () => void

const fakeMicrophone = {
  onNote(listener: typeof noteOn) {
    noteOn = listener
    return () => {}
  },
  onPitch(listener: typeof hear) {
    hear = listener
    return () => {}
  },
  onLost(listener: typeof unplug) {
    unplug = listener
    return () => {}
  },
  close,
}

/** Plucks a string so many cents out of tune, and lets it ring. */
function pluck(midi: number, cents = 0, seconds = 1) {
  act(() => noteOn({ type: 'on', midi, velocity: 1, source: 'microphone', time: now }))
  ring(midi, cents, seconds)
}

/** Goes on hearing a string that was plucked before. */
function ring(midi: number, cents = 0, seconds = 1) {
  act(() => {
    for (const end = now + seconds; now < end; now += 0.02) {
      hear({ frequency: midiToFrequency(midi + cents / 100), level: 0.1, time: now })
    }
  })
}

function tuneAll() {
  for (const midi of [E2, A2, D3, G3, B3, E4]) pluck(midi)
}

const tap = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const onDone = vi.fn()

async function openTuner() {
  const view = render(<TunerScreen onDone={onDone} />)
  await tap('Turn on microphone')
  return view
}

beforeEach(() => {
  now = 0
  close.mockClear()
  onDone.mockClear()
  stopSound.mockClear()
  play.mockClear()
  load.mockReset().mockResolvedValue(undefined)
  vi.mocked(openMicrophone).mockReset().mockResolvedValue(fakeMicrophone)
})

test('asks for the 6th string first', async () => {
  await openTuner()
  expect(screen.getByRole('heading', { name: '6th string, E' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Pluck the 6th string')
  expect(screen.getByRole('button', { name: 'E, 6th string' })).toHaveAttribute('aria-current', 'true')
})

test('says which way to turn the peg', async () => {
  await openTuner()
  pluck(E2, -20)
  expect(screen.getByRole('status')).toHaveTextContent('A little lowTighten the 6th string slowly')
  pluck(E2, 20)
  expect(screen.getByRole('status')).toHaveTextContent('A little highLoosen the 6th string slowly')
})

test('checks which string it is before having one tightened a long way', async () => {
  await openTuner()
  await tap('A, 5th string')
  pluck(E2)
  expect(screen.getByRole('status')).toHaveTextContent('Is it the 5th string you’re plucking?')
})

test('has ringing strings stopped when they drown out the one being tuned', async () => {
  const { container } = await openTuner()
  await tap('E, 1st string')
  pluck(E2)
  expect(screen.getByRole('status')).toHaveTextContent('Other strings are ringing')
  expect(container.querySelector('.gauge__needle')).toBeNull()
})

test('moves on to the next string once one is in tune', async () => {
  await openTuner()
  pluck(E2)
  expect(screen.getByRole('status')).toHaveTextContent('That’s ENext, pluck the 5th string.')
  expect(screen.getByRole('button', { name: 'E, 6th string, in tune' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'A, 5th string' })).toHaveAttribute('aria-current', 'true')
  pluck(A2, -20)
  expect(screen.getByRole('heading', { name: '5th string, A' })).toBeInTheDocument()
})

test('says when the whole guitar is in tune', async () => {
  await openTuner()
  tuneAll()
  expect(screen.getByRole('status')).toHaveTextContent('All six are in tune')
})

test('does not take its own sound for the string', async () => {
  await openTuner()
  await tap('Hear this stringit')
  expect(play).toHaveBeenCalledWith(E2)
  pluck(E2, 0, 2)
  expect(screen.getByRole('status')).toHaveTextContent('This is E')
  expect(screen.queryByRole('button', { name: /in tune/ })).not.toBeInTheDocument()
  now = 3
  pluck(E2)
  expect(screen.getByRole('button', { name: 'E, 6th string, in tune' })).toBeInTheDocument()
})

test('a string heard again after it was tuned is the one to match', async () => {
  await openTuner()
  pluck(E2)
  await tap('Hear this stringit')
  expect(screen.getByRole('heading', { name: '6th string, E' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('This is E')
  now = 5
  pluck(E2)
  expect(screen.getByRole('button', { name: 'E, 6th string, in tune' })).toBeInTheDocument()
})

test('the last string can be heard again once the whole guitar is in tune', async () => {
  await openTuner()
  tuneAll()
  await tap('Hear this stringit')
  expect(screen.getByRole('status')).toHaveTextContent('This is EListen, then match the 1st string to it.')
  now += 3
  pluck(E4)
  expect(screen.getByRole('status')).toHaveTextContent('All six are in tune')
})

test('picking another string stops the sound of the last one', async () => {
  await openTuner()
  await tap('Hear this stringit')
  await tap('A, 5th string')
  expect(stopSound).toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('Pluck the 5th string')
})

test('says so when the sound can’t load, keeps tuning, and tries again', async () => {
  load.mockRejectedValue(new Error('offline'))
  await openTuner()
  await tap('Hear this stringit')
  // The microphone reports all the time, in silence too.
  act(() => hear({ frequency: null, level: 0, time: now }))
  expect(screen.getByRole('status')).toHaveTextContent('The sound didn’t load')
  expect(play).not.toHaveBeenCalled()
  pluck(E2, -20)
  expect(screen.getByRole('status')).toHaveTextContent('A little low')
  load.mockResolvedValue(undefined)
  await tap('Hear this stringit')
  expect(screen.getByRole('status')).toHaveTextContent('This is E')
})

test('a sound that can’t load does not interrupt a string that is ringing', async () => {
  load.mockRejectedValue(new Error('offline'))
  await openTuner()
  pluck(E2, -20)
  await tap('Hear this stringit')
  ring(E2)
  expect(screen.getByRole('button', { name: 'E, 6th string, in tune' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('That’s ENext, pluck the 5th string.')
})

test('says the whole guitar is in tune even if the last string’s sound can’t load', async () => {
  load.mockRejectedValue(new Error('offline'))
  await openTuner()
  for (const midi of [E2, A2, D3, G3, B3]) pluck(midi)
  pluck(E4, -20)
  await tap('Hear this stringit')
  ring(E4)
  expect(screen.getByRole('status')).toHaveTextContent('All six are in tune')
})

test('says so when the sound of a string already in tune can’t load', async () => {
  load.mockRejectedValue(new Error('offline'))
  await openTuner()
  pluck(E2)
  await tap('Hear this stringit')
  ring(E2)
  expect(screen.getByRole('status')).toHaveTextContent('The sound didn’t load')
})

test('a string that loads too late does not undo that it came into tune meanwhile', async () => {
  await openTuner()
  pluck(E2, -20)
  let arrive: () => void
  load.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)))
  await tap('Hear this stringit')
  ring(E2)
  await act(async () => arrive())
  expect(play).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'E, 6th string, in tune' })).toBeInTheDocument()
})

test('nothing plays once the tuner is left, even if it was still loading', async () => {
  const { unmount } = await openTuner()
  await tap('Hear this stringit')
  let arrive: () => void
  load.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)))
  await tap('Hear this stringit')
  unmount()
  expect(stopSound).toHaveBeenCalled()
  await act(async () => arrive())
  expect(play).toHaveBeenCalledTimes(1)
})

test('a string that loads too late is not played over the next one', async () => {
  await openTuner()
  let arrive: () => void
  load.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)))
  await tap('Hear this stringit')
  await tap('A, 5th string')
  await act(async () => arrive())
  expect(play).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('Pluck the 5th string')
})

test('a string that loads too late does not pull the learner back from the next one', async () => {
  await openTuner()
  let arrive: () => void
  load.mockReturnValueOnce(new Promise<void>((resolve) => (arrive = resolve)))
  await tap('Hear this stringit')
  pluck(E2)
  pluck(A2, -20)
  await act(async () => arrive())
  expect(play).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('A little low')
})

test('picking a string stops a sound that started only just before', async () => {
  await openTuner()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Hear this stringit' }))
    await vi.waitFor(() => expect(play).toHaveBeenCalled())
    // Nothing is drawn again before this.
    fireEvent.click(screen.getByRole('button', { name: 'A, 5th string' }))
  })
  expect(stopSound).toHaveBeenCalled()
  now = 1
  pluck(A2, -20)
  expect(screen.getByRole('status')).toHaveTextContent('A little low')
})

test('says how to allow the microphone in Safari', async () => {
  const safari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
  const userAgent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(safari)
  vi.mocked(openMicrophone).mockRejectedValueOnce(new MicrophoneError('blocked'))
  await openTuner()
  expect(screen.getByRole('alert')).toHaveTextContent('Safari is blocking the microphone')
  userAgent.mockRestore()
})

test('says so when the microphone fails to start', async () => {
  vi.mocked(openMicrophone).mockRejectedValueOnce(new MicrophoneError('unsupported'))
  await openTuner()
  expect(screen.getByRole('alert')).toHaveTextContent('The microphone didn’t start')
})

test('explains a blocked microphone, and tries again', async () => {
  vi.mocked(openMicrophone).mockRejectedValueOnce(new MicrophoneError('blocked'))
  await openTuner()
  expect(screen.getByRole('alert')).toHaveTextContent('is blocking the microphone')
  await tap('Try again')
  expect(screen.getByRole('heading', { name: '6th string, E' })).toBeInTheDocument()
})

test('says so when the microphone is unplugged', async () => {
  await openTuner()
  act(() => unplug())
  expect(screen.getByRole('alert')).toHaveTextContent('can’t find a microphone')
  expect(close).toHaveBeenCalled()
})

test('turns the microphone off on leaving, even if it was still being asked for', async () => {
  const { unmount } = await openTuner()
  await tap('Done')
  expect(onDone).toHaveBeenCalled()
  unmount()
  expect(close).toHaveBeenCalledOnce()

  let allow: () => void
  vi.mocked(openMicrophone).mockReturnValue(new Promise((resolve) => (allow = () => resolve(fakeMicrophone))))
  const asking = await openTuner()
  asking.unmount()
  await act(async () => allow())
  expect(close).toHaveBeenCalledTimes(2)
})

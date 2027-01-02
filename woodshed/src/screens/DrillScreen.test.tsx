import { act, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, type ComponentProps } from 'react'
import { wakeAudio } from '../audio/context'
import type { Instrument } from '../audio/instrument'
import type { Staff } from '../components/Staff'
import type { ProgressStore } from '../data/progressStore'
import { cards } from '../engine/cards'
import type { NoteEvent } from '../input/noteSource'
import { MicrophoneError, openMicrophone } from '../input/microphone'
import { SIDEWAYS_PHONE } from '../hooks/useMediaQuery'
import { DrillScreen } from './DrillScreen'

const { store } = vi.hoisted(() => ({
  store: {
    loadAnswers: vi.fn<ProgressStore['loadAnswers']>(),
    saveAnswer: vi.fn<ProgressStore['saveAnswer']>(),
  },
}))
vi.mock('../data/deviceProgressStore', () => ({ createDeviceProgressStore: () => store }))
vi.mock('../audio/context', () => ({ audioContext: () => ({ currentTime: 0 }), wakeAudio: vi.fn() }))
const piano = vi.hoisted(() => ({ load: vi.fn<Instrument['load']>(), play: vi.fn<Instrument['play']>() }))
vi.mock('../audio/piano', () => ({ piano: () => piano }))
vi.mock('../input/microphone', async (original) => ({
  ...(await original<typeof import('../input/microphone')>()),
  openMicrophone: vi.fn(),
}))
// VexFlow can't draw in jsdom.
let staff: ComponentProps<typeof Staff>
let isMusicSlow = false
vi.mock('../components/Staff', () => ({
  Staff: (props: ComponentProps<typeof Staff>) => {
    staff = props
    useEffect(() => (isMusicSlow ? undefined : props.onLoaded?.()), [])
    return null
  },
}))

// As a guitar sounds them, an octave below where they are written.
const SOUNDS: Record<string, number> = { E: 64, F: 65, G: 67 }
const DECK = cards('treble', 'E5 F5 G5')

let noteOn: (event: NoteEvent) => void = () => {}
let unplug: () => void
const close = vi.fn()
const onDone = vi.fn()

const tap = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })))
const pluck = (midi: number) =>
  act(async () => noteOn({ type: 'on', midi, velocity: 1, source: 'microphone', time: 0 }))
const waitForMarker = () => act(() => vi.advanceTimersByTimeAsync(1000))

/** The staff's notes, all measures together. */
const notes = () => staff.score.measures.flat()
const asked = () => notes().find(({ mark }) => mark === 'current')!.pitch.letter
/** Plays the note asked for. */
const playRight = async () => {
  await pluck(SOUNDS[asked()]!)
  await waitForMarker()
}

async function startDrill() {
  render(<DrillScreen deck={DECK} onDone={onDone} />)
  await tap('Turn on microphone')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  isMusicSlow = false
  store.loadAnswers.mockResolvedValue([])
  store.saveAnswer.mockResolvedValue()
  piano.load.mockResolvedValue()
  piano.play.mockReturnValue(null)
  vi.mocked(openMicrophone).mockImplementation(
    async () =>
      ({
        onNote: (listener: typeof noteOn) => {
          noteOn = listener
          return () => void (noteOn = () => {})
        },
        onLost: (listener: typeof unplug) => {
          unplug = listener
          return () => {}
        },
        close,
      }) as unknown as Awaited<ReturnType<typeof openMicrophone>>,
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('marks a right note, saves it, and asks for the next one', async () => {
  await startDrill()
  expect(staff.label).toBe('Note 1 of 8')
  await pluck(SOUNDS[asked()]!)
  expect(screen.getByRole('status')).toHaveTextContent('Yes, that’s')
  expect(notes()[0]!.mark).toBe('just-right')
  expect(screen.queryByRole('button', { name: 'Show me where' })).not.toBeInTheDocument()
  expect(store.saveAnswer).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ instrument: 'guitar', firstTry: true }),
  )
  await waitForMarker()
  expect(notes().map(({ mark }) => mark)).toEqual(['right', 'current', ...Array(6).fill(undefined)])
  expect(screen.getByRole('status')).toHaveTextContent('Play the marked note')
})

test('a wrong note is shown where it was played, and the note is then saved as missed', async () => {
  await startDrill()
  const right = asked()
  await pluck(SOUNDS[right]! + 5)
  expect(notes()[0]!.playedInstead).toBeDefined()
  expect(document.querySelector('.piano-key--wrong')).toHaveTextContent(notes()[0]!.playedInstead!.letter)
  expect(store.saveAnswer).not.toHaveBeenCalled()
  await playRight()
  expect(store.saveAnswer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ firstTry: false }))
})

test('shows where the note is on the fretboard, and goes back to the piano', async () => {
  await startDrill()
  await tap('Show me where')
  expect(screen.getByRole('img', { name: /1st string/ })).toBeInTheDocument()
  await tap('Show the piano')
  expect(screen.queryByRole('img', { name: /1st string/ })).not.toBeInTheDocument()
  await playRight()
  expect(store.saveAnswer).toHaveBeenCalledWith(expect.objectContaining({ firstTry: false }))
})

test('waits on the same note while the microphone is away', async () => {
  await startDrill()
  await playRight()
  const waiting = asked()
  act(() => unplug())
  await tap('Try again')
  expect(asked()).toBe(waiting)
  expect(notes()[0]!.mark).toBe('right')
})

test('finishes with the microphone off, and can be played again', async () => {
  await startDrill()
  for (let note = 0; note < 8; note++) await playRight()
  expect(screen.getByRole('heading', { name: 'You read all 8 notes' })).toBeInTheDocument()
  expect(screen.getByText(/Every one was right the first time/)).toBeInTheDocument()
  expect(close).toHaveBeenCalledOnce()
  await tap('Play it again')
  expect(notes()[0]!.mark).toBe('current')
  expect(screen.getByRole('status')).toHaveTextContent('Play the marked note')
})

test('asks for the microphone if it can’t come back on for another go', async () => {
  await startDrill()
  for (let note = 0; note < 8; note++) await playRight()
  vi.mocked(openMicrophone).mockRejectedValueOnce(new MicrophoneError('missing'))
  await tap('Play it again')
  expect(screen.getByRole('heading', { name: /can’t find a microphone/ })).toBeInTheDocument()
  await tap('Try again')
  expect(notes()[0]!.mark).toBe('current')
})

test('drills without the earlier answers if they can’t be read, and says when new ones weren’t saved', async () => {
  store.loadAnswers.mockRejectedValue(new Error('no database'))
  store.saveAnswer.mockRejectedValueOnce(new Error('no room'))
  await startDrill()
  for (let note = 0; note < 8; note++) await playRight()
  expect(screen.getByText(/This device couldn’t save your answers/)).toBeInTheDocument()
  await tap('Done')
  expect(onDone).toHaveBeenCalledOnce()
})

test('offers another try if the music can’t load, and keeps the learner’s place', async () => {
  await startDrill()
  await playRight()
  act(() => staff.onLoadFailed!())
  expect(screen.getByRole('heading', { name: 'The music didn’t load' })).toBeInTheDocument()
  await tap('Try again')
  expect(notes()[0]!.mark).toBe('right')
})

test('nothing counts until there is music to read', async () => {
  isMusicSlow = true
  await startDrill()
  await pluck(SOUNDS[asked()]!)
  act(() => staff.onLoadFailed!())
  await pluck(SOUNDS.E!)
  expect(store.saveAnswer).not.toHaveBeenCalled()
  await tap('Try again')
  act(() => staff.onLoaded!())
  await pluck(SOUNDS[asked()]!)
  expect(store.saveAnswer).toHaveBeenCalledOnce()
})

test('a microphone still being opened when the drill ends doesn’t stay on', async () => {
  await startDrill()
  for (let note = 0; note < 7; note++) await playRight()
  await pluck(SOUNDS[asked()]!)
  act(() => unplug())
  close.mockClear()
  const open = vi.mocked(openMicrophone).getMockImplementation()!
  let allow = () => {}
  vi.mocked(openMicrophone).mockImplementationOnce(async (context) => {
    await new Promise<void>((resolve) => (allow = resolve))
    return open(context)
  })
  await tap('Try again')
  await waitForMarker()
  expect(screen.getByRole('heading', { name: 'You read all 8 notes' })).toBeInTheDocument()
  await act(async () => allow())
  expect(close).toHaveBeenCalledOnce()
})

/** Presses a piano key, as a screen reader does. */
const pressKey = (midi: number) =>
  act(async () => void fireEvent.click(document.querySelector(`[data-midi="${midi}"]`)!))
// The piano sounds them where they are written.
const keyAsked = () => SOUNDS[asked()]! + 12

async function startPianoDrill() {
  render(<DrillScreen deck={DECK} onDone={onDone} />)
  await tap('Use the on-screen piano')
}

test('the on-screen piano plays the drill with the microphone off', async () => {
  await startPianoDrill()
  expect(wakeAudio).toHaveBeenCalled()
  expect(openMicrophone).not.toHaveBeenCalled()
  const first = keyAsked()
  await pressKey(first)
  expect(piano.play).toHaveBeenCalledWith(first)
  expect(document.querySelector('.piano-key--right')).toHaveAttribute('data-midi', `${first}`)
  expect(store.saveAnswer).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ instrument: 'piano', firstTry: true }),
  )
  await waitForMarker()
  for (let note = 1; note < 8; note++) {
    await pressKey(keyAsked())
    await waitForMarker()
  }
  expect(screen.getByRole('heading', { name: 'You read all 8 notes' })).toBeInTheDocument()
  await tap('Play it again')
  expect(screen.getByRole('group', { name: 'Piano' })).toBeInTheDocument()
  expect(openMicrophone).not.toHaveBeenCalled()
})

test('shows which key to press, and marks a wrong one beside it', async () => {
  await startPianoDrill()
  const right = keyAsked()
  await tap('Show me where')
  expect(document.querySelector('.piano-key--shown')).toHaveAttribute('data-midi', `${right}`)
  expect(screen.getByRole('status')).toHaveTextContent(/white keys right of the second C/)
  expect(screen.queryByRole('button', { name: 'Show me where' })).not.toBeInTheDocument()
  await pressKey(right + 1)
  expect(document.querySelector('.piano-key--wrong')).toHaveAttribute('data-midi', `${right + 1}`)
  expect(document.querySelector('.piano-key--shown')).toBeInTheDocument()
  await pressKey(right)
  expect(document.querySelector('.piano-key--shown')).not.toBeInTheDocument()
  expect(store.saveAnswer).toHaveBeenCalledWith(expect.objectContaining({ firstTry: false }))
  await waitForMarker()
  expect(screen.getByRole('button', { name: 'Show me where' })).toBeInTheDocument()
})

test('goes on with the piano if the microphone is lost', async () => {
  await startDrill()
  await playRight()
  act(() => unplug())
  await tap('Use the on-screen piano')
  expect(staff.label).toBe('Note 2 of 8')
  await pressKey(keyAsked())
  expect(store.saveAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ instrument: 'piano' }))
})

test('a microphone still being asked for doesn’t come on beside the piano', async () => {
  const open = vi.mocked(openMicrophone).getMockImplementation()!
  let allow = () => {}
  vi.mocked(openMicrophone).mockImplementationOnce(async (context) => {
    await new Promise<void>((resolve) => (allow = resolve))
    return open(context)
  })
  await startDrill()
  await tap('Use the on-screen piano')
  await act(async () => allow())
  expect(close).toHaveBeenCalledOnce()
  expect(screen.getByRole('group', { name: 'Piano' })).toBeInTheDocument()
})

test('the piano drill goes on without sound, and says so', async () => {
  piano.load.mockRejectedValue(new Error('offline'))
  await startPianoDrill()
  expect(screen.getByRole('status')).toHaveTextContent('The piano sound didn’t load')
  await pressKey(keyAsked())
  expect(store.saveAnswer).toHaveBeenCalledOnce()
})

test('the computer’s keyboard reaches every note, and can’t move the piano', async () => {
  await startPianoDrill()
  const press = (code: string) => act(async () => void fireEvent.keyDown(window, { code }))
  await press('KeyX')
  expect(document.querySelector('.piano-key')).toHaveAttribute('data-midi', '60')
  const codes: Record<string, string> = { E: 'KeyD', F: 'KeyF', G: 'KeyG' }
  await press(codes[asked()]!)
  expect(store.saveAnswer).toHaveBeenCalledWith(expect.objectContaining({ firstTry: true }))
  expect(document.querySelector('[data-midi="79"] .piano-key__computer')).toHaveTextContent('G')
  expect(document.querySelector('[data-midi="60"] .piano-key__computer')).not.toBeInTheDocument()
})

test('a wrong note on the guitar isn’t marked on the piano the learner changes to', async () => {
  await startDrill()
  await pluck(SOUNDS[asked()]! - 2)
  act(() => unplug())
  await tap('Use the on-screen piano')
  expect(screen.getByRole('status')).toHaveTextContent('Play the marked note')
  expect(document.querySelector('.piano-key--wrong')).not.toBeInTheDocument()
  await pressKey(keyAsked())
  expect(store.saveAnswer).toHaveBeenCalledWith(expect.objectContaining({ firstTry: false }))
})

describe('on a phone held sideways', () => {
  const bar = () => document.querySelector('.feedback-bar')
  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query === SIDEWAYS_PHONE,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    )
  })

  test('one line of feedback takes the place of the progress bar, and is read out in full', async () => {
    await startPianoDrill()
    expect(bar()).not.toBeInTheDocument()
    expect(document.querySelector('.drill__progress')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Play the marked note. Take your time.')
    await pressKey(keyAsked() + 2)
    expect(bar()).toHaveTextContent(/^That was .+\. You want [EFG]\.$/)
    expect(screen.getByRole('status')).toHaveTextContent('white keys right of the first C')
    expect(document.querySelector('.drill__progress')).not.toBeInTheDocument()
  })

  test('says so if the piano has no sound', async () => {
    piano.load.mockRejectedValue(new Error('offline'))
    await startPianoDrill()
    expect(bar()).toHaveTextContent('No sound. Your notes still count.')
  })
})

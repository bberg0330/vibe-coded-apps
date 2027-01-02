import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import App from './App'
import type { Staff } from './components/Staff'
import { PORTRAIT_PHONE } from './hooks/useMediaQuery'

const wakeAudio = vi.hoisted(() => vi.fn())
vi.mock('./audio/context', () => ({ audioContext: () => ({ currentTime: 0 }), wakeAudio }))
vi.mock('./audio/piano', () => ({ piano: () => ({ load: () => Promise.resolve(), play: () => null }) }))
// VexFlow can't draw in jsdom.
let failToLoadMusic: (() => void) | undefined
vi.mock('./components/Staff', () => ({
  Staff: ({ label, onLoadFailed }: ComponentProps<typeof Staff>) => {
    failToLoadMusic = onLoadFailed
    return <div role="img" aria-label={label} />
  },
}))

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

/** Holds a phone upright. Returns a function that turns it sideways. */
function holdUpright() {
  const list = Object.assign(new EventTarget(), { matches: true })
  const never = Object.assign(new EventTarget(), { matches: false })
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => (query === PORTRAIT_PHONE ? list : never) as unknown as MediaQueryList,
  )
  return () =>
    act(() => {
      list.matches = false
      list.dispatchEvent(new Event('change'))
    })
}

afterEach(() => vi.restoreAllMocks())

test('opens on the home screen, with the tuner one tap away', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Woodshed' })).toBeInTheDocument()
  tap('Tune your guitar')
  expect(screen.getByRole('heading', { name: 'Let Woodshed hear your guitar' })).toBeInTheDocument()
  tap('Back')
  expect(screen.getByRole('heading', { name: 'Woodshed' })).toBeInTheDocument()
})

test('asks for an upright phone to be turned, and goes on once it is', () => {
  const turnSideways = holdUpright()
  render(<App />)
  tap(/^Tune/)
  expect(screen.getByRole('heading', { name: 'Turn your phone sideways' })).toBeInTheDocument()
  turnSideways()
  expect(screen.getByRole('button', { name: 'Turn on microphone' })).toBeInTheDocument()
})

test('a learner who stays in portrait is not asked again', () => {
  holdUpright()
  render(<App />)
  tap(/^Tune/)
  tap('Stay in portrait')
  tap('Back')
  tap(/^Tune/)
  expect(screen.getByRole('button', { name: 'Turn on microphone' })).toBeInTheDocument()
})

test('opens the piano, waking the sound in the tap even when the phone has to be turned first', () => {
  const turnSideways = holdUpright()
  render(<App />)
  tap(/^Play the piano/)
  expect(wakeAudio).toHaveBeenCalledOnce()
  expect(screen.getByRole('heading', { name: 'Turn your phone sideways' })).toBeInTheDocument()
  turnSideways()
  expect(screen.getByRole('group', { name: 'Piano' })).toBeInTheDocument()
  tap('Back')
  expect(screen.getByRole('heading', { name: 'Woodshed' })).toBeInTheDocument()
})

test('credits the piano’s recordings, as their licence asks', () => {
  render(<App />)
  expect(screen.getByText(/by Alexander Holm/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'CC BY 3.0' })).toHaveAttribute(
    'href',
    expect.stringContaining('/by/3.0/'),
  )
})

test('practice starts from the home screen, and Back returns to it', () => {
  render(<App />)
  tap('Practice E, F and G')
  expect(screen.getByRole('button', { name: 'Turn on microphone' })).toBeInTheDocument()
  tap('Back')
  expect(screen.getByRole('heading', { name: 'Your first three notes' })).toBeInTheDocument()
})

test('the home screen goes without its picture if the music can’t load', () => {
  render(<App />)
  expect(screen.getByRole('img', { name: 'E, F and G on the treble staff' })).toBeInTheDocument()
  act(() => failToLoadMusic!())
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Practice E, F and G' })).toBeInTheDocument()
})

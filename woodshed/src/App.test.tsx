import { act, fireEvent, render, screen } from '@testing-library/react'
import App from './App'
import { PORTRAIT_PHONE } from './hooks/useMediaQuery'

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

/** Holds a phone upright. Returns a function that turns it sideways. */
function holdUpright() {
  const list = Object.assign(new EventTarget(), { matches: true })
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    expect(query).toBe(PORTRAIT_PHONE)
    return list as unknown as MediaQueryList
  })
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

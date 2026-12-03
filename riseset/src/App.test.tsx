import { render, screen } from '@testing-library/react'
import App from './App'

// Pin the user to New York so the sun-based theme doesn't depend on the test machine.
vi.mock('./lib/place', async (orig) => ({
  ...(await orig<typeof import('./lib/place')>()),
  deviceTimeZone: () => 'America/New_York',
}))

describe('App', () => {
  afterEach(() => vi.useRealTimers())

  it('shows the morning routine in Morning colours at midday', () => {
    vi.useFakeTimers({ now: new Date('2026-12-03T17:00:00Z'), toFake: ['Date'] })
    render(<App />)
    expect(screen.getByText('riseset')).toBeInTheDocument()
    expect(document.documentElement.dataset.mode).toBe('morning')
  })

  it('switches to Night colours after a winter sunset', () => {
    vi.useFakeTimers({ now: new Date('2026-12-03T22:00:00Z'), toFake: ['Date'] })
    render(<App />)
    expect(document.documentElement.dataset.mode).toBe('night')
  })
})

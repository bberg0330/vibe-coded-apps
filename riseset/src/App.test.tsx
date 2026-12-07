import { render, screen } from '@testing-library/react'
import App from './App'

const session = vi.hoisted(() => ({ current: null as null | { access_token: string } | undefined }))
const api = vi.hoisted(() => vi.fn())

vi.mock('./lib/useSession', () => ({ useSession: () => session.current }))
vi.mock('./lib/api', async (orig) => ({ ...(await orig<typeof import('./lib/api')>()), api }))
// Pin the time zone so the sun-based theme doesn't depend on the test machine.
vi.mock('./lib/place', async (orig) => ({ ...(await orig<typeof import('./lib/place')>()), deviceTimeZone: () => 'America/New_York' }))

describe('App', () => {
  afterEach(() => { vi.useRealTimers(); api.mockReset() })

  it('shows sign-in when signed out, in Morning colours at midday', () => {
    vi.useFakeTimers({ now: new Date('2026-12-03T17:00:00Z'), toFake: ['Date'] })
    session.current = null
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Your skin, on a schedule.' })).toBeInTheDocument()
    expect(document.documentElement.dataset.mode).toBe('morning')
  })

  it('uses Night colours after a winter sunset', () => {
    vi.useFakeTimers({ now: new Date('2026-12-03T22:00:00Z'), toFake: ['Date'] })
    session.current = null
    render(<App />)
    expect(document.documentElement.dataset.mode).toBe('night')
  })

  it('starts the quiz for a signed-in user who hasn’t taken it', async () => {
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    api.mockResolvedValue({ onboarded: false })
    render(<App />)
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
  })
})

describe('App shelf', () => {
  afterEach(() => api.mockReset())
  it('shows the Shelf for a signed-in user who has taken the quiz', async () => {
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    api.mockResolvedValue({ onboarded: true, profile: { pregnant: false }, shelf: [] })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Start with what you own' })).toBeInTheDocument()
  })
})

describe('App errors', () => {
  it('shows a retry instead of the quiz when loading the profile fails', async () => {
    const { ApiError } = await vi.importActual<typeof import('./lib/api')>('./lib/api')
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    api.mockRejectedValueOnce(new ApiError('Riseset isn’t set up yet.', 503)).mockResolvedValueOnce({ onboarded: false })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'We couldn’t load your routine' })).toBeInTheDocument()
    expect(screen.queryByText('Question 1 of 5')).toBeNull()
    screen.getByRole('button', { name: 'Try again' }).click()
    expect(await screen.findByText('Question 1 of 5')).toBeInTheDocument()
  })
})

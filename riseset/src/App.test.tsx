import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

describe('App tabs', () => {
  afterEach(() => api.mockReset())
  const emptyWeek = {
    today: '2026-12-09', weekStart: '2026-12-07', reminders: { morning: 450, evening: 1290 }, morning: [],
    nights: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(7 + i).padStart(2, '0')}`, kind: 'recovery', active: null, steps: [], reason: '' })),
    notes: [], checked: [], checkedYesterday: [], lastNight: { date: '2026-12-08', kind: 'recovery', active: null, steps: [], reason: '', activeName: null, activeDone: false }, checkinToday: null, ahead: [], pausedThrough: null, changesOn: '2026-12-09', recovery: null, shelfHasNightActives: false,
  }
  it('shows the week 1 check-in on day 7 and drops it for good once answered', async () => {
    localStorage.clear()
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    const cleanser = { id: 's1', name: 'Gel cleanser', step: 'cleanse', active: null }
    api.mockImplementation((path: string) => Promise.resolve(
      path === 'week' ? { ...emptyWeek, morning: [cleanser], nights: emptyWeek.nights.map((n) => ({ ...n, steps: [cleanser] })) }
        : path === 'feedback' ? { saved: true }
          : { onboarded: true, profile: { pregnant: false }, shelf: [], checkins: { startedOn: '2026-12-02', answered: [] } },
    ))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('heading', { name: /One week in/ })).not.toBeInTheDocument()
    // Leaving Today and coming back doesn't bring it back.
    const nav = screen.getByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Learn' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Today' }))
    expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument()
  })

  it('asks a tester with an empty shelf too, and drops a check-in answered on another device', async () => {
    localStorage.clear()
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    let answered: string[] = []
    api.mockImplementation((path: string) => Promise.resolve(path === 'week' ? emptyWeek
      : { onboarded: true, profile: { pregnant: false }, shelf: [], checkins: { startedOn: '2026-12-02', answered } }))
    render(<App />)
    expect(await screen.findByRole('heading', { name: /One week in/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nothing to do yet' })).toBeInTheDocument()
    answered = ['week1']
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(screen.queryByRole('heading', { name: /One week in/ })).not.toBeInTheDocument())
  })

  it('swaps a product from the Shelf, using the server’s date, and keeps working when the week fails to load', async () => {
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    const old = { id: 'old', productId: null, brand: null, name: 'Old retinol', step: 'treat', activeClass: 'retinoid', usage: 'auto', inUse: true }
    let weekFails = false
    api.mockImplementation((path: string) => {
      if (path === 'week') return weekFails ? Promise.reject(new Error('offline')) : Promise.resolve({ ...emptyWeek, changesOn: '2026-12-10' })
      if (path === 'shelf') return Promise.resolve({ item: { ...old, id: 'new', name: 'New retinol', startedOn: '2026-12-10' } })
      return Promise.resolve({ onboarded: true, profile: { pregnant: false }, shelf: [old] })
    })
    render(<App />)
    fireEvent.click(within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Shelf' }))
    weekFails = true
    fireEvent.click(screen.getByRole('button', { name: 'Add a product' }))
    fireEvent.click(screen.getByRole('button', { name: /Can’t find it/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New retinol' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Treatment or serum' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Retinol or retinal' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Looks good' }))
    expect(screen.getByText('New retinol')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Retired' })).getByText('Old retinol')).toBeInTheDocument()
  })

  it('opens Today for a signed-in user who has taken the quiz, and switches to Week, Learn and Shelf', async () => {
    session.current = { access_token: 't', user: { id: 'u1' } } as never
    api.mockImplementation((path: string) => Promise.resolve(path === 'week' ? emptyWeek : { onboarded: true, profile: { pregnant: false }, shelf: [] }))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Nothing to do yet' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('button', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav).getByRole('button', { name: 'Week' }))
    expect(await screen.findByRole('heading', { name: 'This week' })).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Week' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(within(nav).getByRole('button', { name: 'Learn' }))
    expect(await screen.findByRole('heading', { name: 'Learn' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Signs you’re overdoing actives/ }))
    expect(screen.getByRole('heading', { level: 1, name: 'Signs you’re overdoing actives' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Article' })).getByRole('button', { name: 'Learn' }))
    expect(screen.getByRole('button', { name: /Signs you’re overdoing actives.*Read$/ })).toBeInTheDocument()
    fireEvent.click(within(nav).getByRole('button', { name: 'Shelf' }))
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

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PlexSettings, formatChecked, plexCaption } from './PlexSettings'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const status = (state: string, extra = {}) => ({ status: { state, libraries: 2, checkedAt: null, ...extra } })

/** Answers /api/plex POSTs by action. */
function stubPlex(answers: Record<string, unknown>) {
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => ok(answers[JSON.parse(String(init?.body)).action]))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('plexCaption', () => {
  const now = new Date(2026, 11, 18, 12, 0)
  it('says how many libraries and when they were checked', () => {
    expect(plexCaption({ state: 'connected', libraries: 2, checkedAt: new Date(2026, 11, 18, 8, 2).toISOString() }, now))
      .toBe('2 libraries · checked today 8:02 am')
    expect(plexCaption({ state: 'connected', libraries: 1, checkedAt: null }, now)).toBe('Checking your libraries…')
    expect(plexCaption({ state: 'expired', libraries: 1, checkedAt: null }, now)).toMatch(/expired/)
  })
  it('formats older checks by day', () => {
    expect(formatChecked(new Date(2026, 11, 17, 21, 30).toISOString(), now)).toBe('yesterday 9:30 pm')
    expect(formatChecked(new Date(2026, 11, 10, 9, 0).toISOString(), now)).toBe('10 Dec')
  })
})

describe('PlexSettings', () => {
  it('is hidden when the server is not set up for Plex', async () => {
    const fetch = stubPlex({ refresh: status('unavailable') })
    const { container } = render(<PlexSettings onError={() => {}} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('offers Reconnect with the expired caption', async () => {
    stubPlex({ refresh: status('expired') })
    render(<PlexSettings onError={() => {}} />)
    expect(await screen.findByRole('button', { name: /^Reconnect\sPlex$/ })).toBeInTheDocument()
    expect(screen.getByText(/sign-in expired/)).toHaveClass('danger')
  })

  it('disconnects and hands Undo to the toast', async () => {
    const fetch = stubPlex({ refresh: status('connected'), disconnect: status('disconnected'), undoDisconnect: status('connected') })
    const onDisconnected = vi.fn()
    render(<PlexSettings onError={() => {}} onDisconnected={onDisconnected} />)
    await userEvent.click(await screen.findByRole('button', { name: /^Disconnect\sPlex$/ }))
    expect(await screen.findByRole('button', { name: /^Connect\sPlex$/ })).toBeInTheDocument()

    onDisconnected.mock.calls[0][0]()
    expect(await screen.findByRole('button', { name: /^Disconnect\sPlex$/ })).toBeInTheDocument()
    expect(fetch.mock.calls.map((c) => JSON.parse(String(c[1]?.body)).action)).toEqual(['refresh', 'disconnect', 'undoDisconnect'])
  })

  it('connects through Plex’s sign-in page, polling until approved', async () => {
    const popup = { location: { href: '' }, close: vi.fn() }
    vi.stubGlobal('open', vi.fn(() => popup))
    let polls = 0
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const { action } = JSON.parse(String(init?.body))
      if (action === 'refresh') return ok(status('disconnected'))
      if (action === 'start') return ok({ pinId: 7, authUrl: 'https://app.plex.tv/auth#?code=x' })
      polls += 1
      return ok(polls < 2 ? { pending: true } : status('connected'))
    }))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<PlexSettings onError={() => {}} />)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(await screen.findByRole('button', { name: /^Connect\sPlex$/ }))
    await vi.advanceTimersByTimeAsync(4100)
    expect(await screen.findByRole('button', { name: /^Disconnect\sPlex$/ })).toBeInTheDocument()
    expect(popup.location.href).toBe('https://app.plex.tv/auth#?code=x')
    expect(popup.close).toHaveBeenCalled()
  })

  it('reports a failed connect', async () => {
    const popup = { location: { href: '' }, close: vi.fn() }
    vi.stubGlobal('open', vi.fn(() => popup))
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) =>
      JSON.parse(String(init?.body)).action === 'refresh' ? ok(status('disconnected')) : { ok: false, status: 502, json: async () => ({}) }))
    const onError = vi.fn()
    render(<PlexSettings onError={onError} />)
    await userEvent.click(await screen.findByRole('button', { name: /^Connect\sPlex$/ }))
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Couldn't connect to Plex. Try again in a moment."))
    expect(popup.close).toHaveBeenCalled()
  })
})

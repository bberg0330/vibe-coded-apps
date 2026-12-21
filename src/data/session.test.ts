import { describe, it, expect, vi, afterEach } from 'vitest'
import { apiUrl, apiFetch } from './session'
import { setSnapshotBackendForTests, type SavedHousehold, type SnapshotBackend } from './offlineSnapshot'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('apiUrl', () => {
  it('stays on the same origin in a browser, so previews call their own API', () => {
    expect(apiUrl('/api/session')).toBe('/api/session')
  })

  it('uses the production URL from a non-web shell such as the iOS build', () => {
    vi.stubGlobal('location', { protocol: 'capacitor:' })
    expect(apiUrl('/api/store')).toBe('https://lb-movie-night-app.vercel.app/api/store')
  })

  it('honours VITE_API_ENDPOINT (the full store URL) as the base', () => {
    vi.stubEnv('VITE_API_ENDPOINT', 'https://staging.example.com/api/store')
    expect(apiUrl('/api/session')).toBe('https://staging.example.com/api/session')
  })
})

describe('locking', () => {
  it('wipes the saved household copy when the server says the device is locked', async () => {
    let held: SavedHousehold | null = { store: {} as never, scores: {}, savedAt: 'x' }
    const backend: SnapshotBackend = {
      get: async () => held, put: async (v) => { held = v }, remove: async () => { held = null },
    }
    setSnapshotBackendForTests(backend)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }))

    await apiFetch('/api/store')
    await vi.waitFor(() => expect(held).toBeNull())
    setSnapshotBackendForTests(null)
  })
})

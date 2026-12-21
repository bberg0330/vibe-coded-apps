// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

/** The shipped worker, run against fake caches and a fake network (no browser involved). */
const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

type Handler = (event: unknown) => void

function makeCaches() {
  const stores = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (key: string) => store.get(key)?.clone(),
      put: async (key: string, res: Response) => { store.set(key, res) },
      keys: async () => [...store.keys()],
      delete: async (key: string) => store.delete(key),
    }
  }
  return {
    stores,
    api: { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) },
  }
}

function load(source = SOURCE) {
  const handlers: Record<string, Handler> = {}
  const caches = makeCaches()
  const fetchFake = vi.fn<(input: unknown, init?: RequestInit) => Promise<Response>>()
  const self = {
    location: { origin: 'https://movie.test' },
    addEventListener: (type: string, fn: Handler) => { handlers[type] = fn },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => {}) },
    registration: { unregister: vi.fn(async () => true) },
  }
  runInNewContext(source, {
    self, caches: caches.api, fetch: fetchFake, URL, Promise,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  })
  return { handlers, caches, fetch: fetchFake, self }
}

type Dispatched = { answered: boolean; response: Promise<Response> | undefined; waits: Promise<unknown>[] }

/** Fires a fetch event; `answered` is false when the worker left the request to the browser. */
function dispatch(handlers: Record<string, Handler>, request: { url: string; method?: string; mode?: string }): Dispatched {
  const out: Dispatched = { answered: false, response: undefined, waits: [] }
  handlers.fetch({
    request: { method: 'GET', mode: 'cors', ...request },
    respondWith: (p: Promise<Response>) => { out.answered = true; out.response = p },
    waitUntil: (p: Promise<unknown>) => { out.waits.push(p) },
  })
  return out
}

const page = (body: string, init?: ResponseInit) => new Response(body, init)
const navigate = { url: 'https://movie.test/', mode: 'navigate' }

/** A finished page load: the answer is in, and so is the copy kept for later. */
async function visit(handlers: Record<string, Handler>) {
  const d = dispatch(handlers, navigate)
  await d.response
  await Promise.all(d.waits)
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('what the worker leaves alone', () => {
  it('never answers /api/*, writes, or other sites', () => {
    const { handlers } = load()
    expect(dispatch(handlers, { url: 'https://movie.test/api/store' }).answered).toBe(false)
    expect(dispatch(handlers, { url: 'https://movie.test/api/scores' }).answered).toBe(false)
    expect(dispatch(handlers, { url: 'https://movie.test/', method: 'POST', mode: 'navigate' }).answered).toBe(false)
    expect(dispatch(handlers, { url: 'https://api.themoviedb.org/3/search/movie' }).answered).toBe(false)
    expect(dispatch(handlers, { url: 'https://movie.test/manifest.webmanifest' }).answered).toBe(false)
  })
})

describe('the page (network first)', () => {
  it('serves the network copy and keeps it for later', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockResolvedValue(page('v1'))
    const d = dispatch(handlers, navigate)
    expect(await (await d.response)!.text()).toBe('v1')
    await Promise.all(d.waits)
    expect(await (await caches.stores.get('mn-shell-v1')!.get('/')!.text())).toBe('v1')
  })

  it('serves the kept copy when the network is gone', async () => {
    const { handlers, fetch } = load()
    fetch.mockResolvedValueOnce(page('v1'))
    await visit(handlers)
    fetch.mockRejectedValue(new Error('offline'))
    expect(await (await dispatch(handlers, navigate).response)!.text()).toBe('v1')
  })

  it('serves the kept copy when the network is slower than 3 seconds', async () => {
    const { handlers, fetch } = load()
    fetch.mockResolvedValueOnce(page('v1'))
    await visit(handlers)
    fetch.mockReturnValue(new Promise(() => {}))
    const d = dispatch(handlers, navigate)
    await vi.advanceTimersByTimeAsync(3000)
    expect(await (await d.response)!.text()).toBe('v1')
  })

  it('serves the kept copy when the server errors, and does not keep the error', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockResolvedValueOnce(page('v1'))
    await visit(handlers)
    fetch.mockResolvedValue(page('boom', { status: 502 }))
    expect(await (await dispatch(handlers, navigate).response)!.text()).toBe('v1')
    expect(await caches.stores.get('mn-shell-v1')!.get('/')!.text()).toBe('v1')
  })

  it('lets a redirect through instead of hiding it behind the kept copy', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockResolvedValueOnce(page('v1'))
    await visit(handlers)
    const redirect = { ok: false, type: 'opaqueredirect', clone: () => redirect } as unknown as Response
    fetch.mockResolvedValue(redirect)
    expect(await dispatch(handlers, navigate).response).toBe(redirect)
    expect(await caches.stores.get('mn-shell-v1')!.get('/')!.text()).toBe('v1')
  })

  it('with nothing kept yet, fails offline like the browser would', async () => {
    const { handlers, fetch } = load()
    fetch.mockRejectedValue(new Error('offline'))
    await expect(dispatch(handlers, navigate).response).rejects.toThrow('offline')
  })

  it('a new release wins when the network answers in time', async () => {
    const { handlers, fetch } = load()
    fetch.mockResolvedValueOnce(page('v1'))
    await visit(handlers)
    fetch.mockResolvedValue(page('v2'))
    expect(await (await dispatch(handlers, navigate).response)!.text()).toBe('v2')
  })
})

describe('built files and posters (cache first)', () => {
  it('fetches a hashed asset once, then serves it from the device', async () => {
    const { handlers, fetch } = load()
    fetch.mockImplementation(async () => page('js'))
    const asset = { url: 'https://movie.test/assets/index-abc123.js' }
    expect(await (await dispatch(handlers, asset).response)!.text()).toBe('js')
    expect(await (await dispatch(handlers, asset).response)!.text()).toBe('js')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('asks the image host with CORS (no opaque responses) and keeps the poster', async () => {
    const { handlers, fetch } = load()
    fetch.mockImplementation(async () => page('jpg'))
    const poster = { url: 'https://image.tmdb.org/t/p/w185/abc.jpg' }
    await (await dispatch(handlers, poster).response)
    await (await dispatch(handlers, poster).response)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(poster.url, { mode: 'cors', credentials: 'omit' })
  })

  it('falls back to a plain request if the CORS one fails, without keeping it', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockRejectedValueOnce(new TypeError('cors')).mockResolvedValueOnce(page('jpg'))
    const res = await dispatch(handlers, { url: 'https://image.tmdb.org/t/p/w185/x.jpg' }).response
    expect(await res!.text()).toBe('jpg')
    expect(caches.stores.get('mn-images-v1')?.size ?? 0).toBe(0)
  })

  it('keeps the newest 300 posters and drops the oldest', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockImplementation(async () => page('jpg'))
    for (let i = 0; i < 303; i++) await dispatch(handlers, { url: `https://image.tmdb.org/t/p/w185/${i}.jpg` }).response
    const kept = [...caches.stores.get('mn-images-v1')!.keys()]
    expect(kept).toHaveLength(300)
    expect(kept[0]).toContain('/3.jpg')
    expect(kept.at(-1)).toContain('/302.jpg')
  })

  it('does not keep a failed answer', async () => {
    const { handlers, caches, fetch } = load()
    fetch.mockResolvedValue(page('nope', { status: 404 }))
    await dispatch(handlers, { url: 'https://image.tmdb.org/t/p/w185/gone.jpg' }).response
    expect(caches.stores.get('mn-images-v1')?.size ?? 0).toBe(0)
  })
})

describe('install and activate', () => {
  it('takes over at once and drops caches from older versions', async () => {
    const { handlers, caches, self } = load()
    handlers.install({})
    expect(self.skipWaiting).toHaveBeenCalled()
    await caches.api.open('mn-shell-v0')
    await caches.api.open('mn-shell-v1')
    const waits: Promise<unknown>[] = []
    handlers.activate({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect([...caches.stores.keys()]).toEqual(['mn-shell-v1'])
    expect(self.clients.claim).toHaveBeenCalled()
  })
})

describe('the kill switch (rollback)', () => {
  const killed = SOURCE.replace('const KILL_SWITCH = false', 'const KILL_SWITCH = true')

  it('is off in the shipped file and flips with one edit', () => {
    expect(SOURCE).toContain('const KILL_SWITCH = false')
    expect(killed).not.toBe(SOURCE)
  })

  it('on activation, deletes every cache it made and unregisters itself', async () => {
    const { handlers, caches, self } = load(killed)
    await caches.api.open('mn-shell-v1')
    await caches.api.open('mn-images-v1')
    const waits: Promise<unknown>[] = []
    handlers.activate({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect(caches.stores.size).toBe(0)
    expect(self.registration.unregister).toHaveBeenCalled()
    expect(self.clients.claim).not.toHaveBeenCalled()
  })

  it('answers no request at all', () => {
    const { handlers } = load(killed)
    expect(dispatch(handlers, navigate).answered).toBe(false)
    expect(dispatch(handlers, { url: 'https://image.tmdb.org/t/p/w185/a.jpg' }).answered).toBe(false)
  })
})

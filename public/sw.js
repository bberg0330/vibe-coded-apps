// Movie Night's service worker: keeps the app shell and recent posters on the
// device, so the app opens (and shows its own error screen) on bad signal.
//
// It deliberately does little:
//   - It never touches /api/*, and never touches anything but GET. Household
//     data is the app's business (see docs/RUNNING.md, "Offline shell").
//   - The shell is network-first: online, a new release always wins. The cached
//     copy is only the fallback when the network is slow (3s) or gone.
//
// ROLLBACK: set KILL_SWITCH to true and deploy. Each device's next visit
// installs that version, which deletes every cache this worker made and
// unregisters itself; the app then runs as it did before the worker existed.
const KILL_SWITCH = false

/** index.html and the hashed /assets/* files. Bump the number to drop everything cached so far. */
const SHELL_CACHE = 'mn-shell-v1'
/** Posters and photos from TMDB's image host. */
const IMAGE_CACHE = 'mn-images-v1'
const CURRENT_CACHES = [SHELL_CACHE, IMAGE_CACHE]

/** How long a navigation waits for the network before showing the cached shell. */
const NETWORK_TIMEOUT_MS = 3000
/** Oldest entries go first once a cache holds more than this. */
const MAX_IMAGES = 300
const MAX_ASSETS = 80

const IMAGE_HOST = 'image.tmdb.org'
/** Every route is the same hash-routed page, so one cached copy serves them all. */
const SHELL_KEY = '/'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    if (KILL_SWITCH) {
      await Promise.all(names.map((name) => caches.delete(name)))
      await self.registration.unregister()
      return
    }
    await Promise.all(names.filter((name) => !CURRENT_CACHES.includes(name)).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  if (KILL_SWITCH) return
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return
    if (request.mode === 'navigate') {
      event.respondWith(shell(event))
    } else if (url.pathname.startsWith('/assets/')) {
      event.respondWith(cacheFirst(SHELL_CACHE, request.url, MAX_ASSETS, async () => ({ res: await fetch(request), cacheable: true })))
    }
  } else if (url.hostname === IMAGE_HOST) {
    // An <img> asks without CORS, which would cache an opaque (and quota-hungry) response; the host allows CORS, so ask that way.
    event.respondWith(cacheFirst(IMAGE_CACHE, request.url, MAX_IMAGES, async () => {
      try {
        return { res: await fetch(request.url, { mode: 'cors', credentials: 'omit' }), cacheable: true }
      } catch {
        // CORS refused: show the image as the browser would have, but keep nothing (it would be opaque).
        return { res: await fetch(request), cacheable: false }
      }
    }))
  }
})

/** The page: from the network when it answers in time, else the copy kept from the last good load. */
async function shell(event) {
  const cache = await caches.open(SHELL_CACHE)
  const cached = await cache.match(SHELL_KEY)

  const fresh = fetch(event.request).then((res) => {
    if (res.ok) {
      event.waitUntil(cache.put(SHELL_KEY, res.clone()))
      return res
    }
    // A redirect (a login in front of a preview, say) is the server's answer, not a failure to hide behind the kept copy.
    if (res.type === 'opaqueredirect') return res
    return cached ?? res
  })
  if (!cached) return fresh

  // Keep the network request going after a timeout so the cache still refreshes.
  event.waitUntil(fresh.catch(() => {}))
  const timedOut = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS))
  return Promise.race([fresh.catch(() => cached), timedOut])
}

/** A cached answer if there is one; otherwise `load()` it, keep a good one, and keep the cache within `max` entries. */
async function cacheFirst(cacheName, key, max, load) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(key)
  if (hit) return hit
  const { res, cacheable } = await load()
  if (cacheable && res.ok) {
    await cache.put(key, res.clone())
    await trim(cache, max)
  }
  return res
}

async function trim(cache, max) {
  const keys = await cache.keys()
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key)
}

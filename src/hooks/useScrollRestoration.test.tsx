import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render } from '@testing-library/react'
import { setNavigation, useScrollRestoration } from './useScrollRestoration'

function TestComponent({ routeKey, ready }: { routeKey: string; ready: boolean }) {
  useScrollRestoration(routeKey, ready)
  return <div style={{ height: '3000px' }}>content</div>
}

beforeEach(() => {
  sessionStorage.clear()
  setNavigation('forward')
  // Mock window.scrollTo and scrollY
  let currentScrollY = 0
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    get: () => currentScrollY,
  })
  window.scrollTo = vi.fn((x: number, y: number) => {
    currentScrollY = y
    window.dispatchEvent(new Event('scroll'))
  }) as unknown as typeof window.scrollTo
})

describe('useScrollRestoration', () => {
  it('restores a saved scroll position once ready, coming back through history', () => {
    sessionStorage.setItem('mn.scroll:movie/153', '400')
    setNavigation('back')
    render(<TestComponent routeKey="movie/153" ready />)
    expect(window.scrollY).toBe(400)
  })

  it('does not restore anything while not ready', () => {
    sessionStorage.setItem('mn.scroll:movie/153', '400')
    setNavigation('back')
    render(<TestComponent routeKey="movie/153" ready={false} />)
    expect(window.scrollY).toBe(0)
  })

  it('does nothing when there is no saved position', () => {
    render(<TestComponent routeKey="movie/999" ready />)
    expect(window.scrollY).toBe(0)
  })

  it('saves the current scroll position on unmount', () => {
    const { unmount } = render(<TestComponent routeKey="movie/153" ready />)
    window.scrollTo(0, 777)

    unmount()

    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('777')
  })

  it('keeps separate saved positions for different route keys', () => {
    const first = render(<TestComponent routeKey="movie/1" ready />)
    window.scrollTo(0, 111)
    first.unmount()

    const second = render(<TestComponent routeKey="movie/2" ready />)
    window.scrollTo(0, 222)
    second.unmount()

    expect(sessionStorage.getItem('mn.scroll:movie/1')).toBe('111')
    expect(sessionStorage.getItem('mn.scroll:movie/2')).toBe('222')
  })

  it('saves the current scroll position on pagehide, without unmounting', () => {
    render(<TestComponent routeKey="movie/153" ready />)
    window.scrollTo(0, 500)

    window.dispatchEvent(new Event('pagehide'))

    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('500')
  })

  it('saves the current scroll position when visibility becomes hidden', () => {
    render(<TestComponent routeKey="movie/153" ready />)
    window.scrollTo(0, 600)

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    })
    document.dispatchEvent(new Event('visibilitychange'))

    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('600')
  })

  it('removes its listeners on unmount so a stale instance cannot overwrite a later screen', () => {
    const { unmount } = render(<TestComponent routeKey="movie/153" ready />)
    window.scrollTo(0, 300)

    unmount()
    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('300')

    // A different screen now owns this route key's storage.
    sessionStorage.setItem('mn.scroll:movie/153', '999')
    window.scrollTo(0, 123)

    // If the unmounted hook's pagehide listener were still attached, it
    // would overwrite the storage with the stale scrollY of 123.
    window.dispatchEvent(new Event('pagehide'))

    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('999')
  })

  it('opens a newly visited screen at the top, not where the last screen was scrolled', () => {
    window.scrollTo(0, 900) // the previous screen's position
    render(<TestComponent routeKey="movie/674" ready={false} />)
    expect(window.scrollY).toBe(0)
  })

  it('opens a screen at the top on a fresh visit even if it has an old saved position', () => {
    sessionStorage.setItem('mn.scroll:movie/674', '400')
    render(<TestComponent routeKey="movie/674" ready />)
    expect(window.scrollY).toBe(0)
  })

  it('saves where the user scrolled, not where the page ends up after the next screen replaces it', () => {
    const { unmount } = render(<TestComponent routeKey="movie/153" ready />)
    window.scrollTo(0, 800)
    // The next screen is shorter, so the browser clamps scrollY before the old screen unmounts.
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => 200 })
    unmount()
    expect(sessionStorage.getItem('mn.scroll:movie/153')).toBe('800')
  })

  it('saves each route key its own position when one component switches keys', () => {
    const { rerender } = render(<TestComponent routeKey="search" ready />)
    window.scrollTo(0, 650)
    rerender(<TestComponent routeKey="log" ready />)
    expect(sessionStorage.getItem('mn.scroll:search')).toBe('650')
  })

  it('restores once its data is ready, after first rendering without it', () => {
    sessionStorage.setItem('mn.scroll:watchlist', '400')
    setNavigation('back')
    const { rerender } = render(<TestComponent routeKey="watchlist" ready={false} />)
    expect(window.scrollY).toBe(0)
    rerender(<TestComponent routeKey="watchlist" ready />)
    expect(window.scrollY).toBe(400)
  })

  it('restores only once, even if ready goes false and true again', () => {
    sessionStorage.setItem('mn.scroll:watchlist', '400')
    setNavigation('back')
    const { rerender } = render(<TestComponent routeKey="watchlist" ready />)
    window.scrollTo(0, 50)
    rerender(<TestComponent routeKey="watchlist" ready={false} />)
    rerender(<TestComponent routeKey="watchlist" ready />)
    expect(window.scrollY).toBe(50)
  })

  it('skips the restore if the user scrolled by hand while the screen was loading', () => {
    sessionStorage.setItem('mn.scroll:watchlist', '400')
    setNavigation('back')
    const { rerender } = render(<TestComponent routeKey="watchlist" ready={false} />)
    window.dispatchEvent(new Event('touchmove'))
    window.scrollTo(0, 120)
    rerender(<TestComponent routeKey="watchlist" ready />)
    expect(window.scrollY).toBe(120)
  })

  it('keeps the saved position if the user leaves before the data loads', () => {
    sessionStorage.setItem('mn.scroll:watchlist', '400')
    setNavigation('back')
    const { unmount } = render(<TestComponent routeKey="watchlist" ready={false} />)
    unmount()
    expect(sessionStorage.getItem('mn.scroll:watchlist')).toBe('400')
  })

  it('saves where the user scrolled on a fresh visit, even before the data is ready', () => {
    const { unmount } = render(<TestComponent routeKey="watchlist" ready={false} />)
    window.scrollTo(0, 333)
    unmount()
    expect(sessionStorage.getItem('mn.scroll:watchlist')).toBe('333')
  })
})

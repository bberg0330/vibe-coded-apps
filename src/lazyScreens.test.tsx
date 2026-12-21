import { describe, it, expect, vi, afterEach } from 'vitest'
import { lazy } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Lazy, preloadScreens, preloadScreensWhenIdle } from './lazyScreens'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('Lazy', () => {
  it('shows a placeholder while a screen loads, then the screen', async () => {
    let release: (m: { default: () => JSX.Element }) => void = () => {}
    const Slow = lazy(() => new Promise<{ default: () => JSX.Element }>((r) => { release = r }))
    render(<Lazy><Slow /></Lazy>)
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    release({ default: () => <p>Rewind</p> })
    expect(await screen.findByText('Rewind')).toBeInTheDocument()
  })

  it('shows nothing while a sheet loads', () => {
    const Never = lazy(() => new Promise<{ default: () => JSX.Element }>(() => {}))
    const { container } = render(<Lazy sheet><Never /></Lazy>)
    expect(container).toBeEmptyDOMElement()
  })

  it('offers a reload when the screen file cannot be fetched (an old tab after a release)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const Broken = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')))
    render(<Lazy><Broken /></Lazy>)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this screen.")
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(reload).toHaveBeenCalled()
  })
})

describe('preloading', () => {
  it('fetches every split-out screen', async () => {
    await expect(preloadScreens()).resolves.toBeUndefined()
  })

  it('waits for an idle moment, and can be cancelled', () => {
    const ric = vi.fn().mockReturnValue(7)
    const cic = vi.fn()
    vi.stubGlobal('requestIdleCallback', ric)
    vi.stubGlobal('cancelIdleCallback', cic)

    const cancel = preloadScreensWhenIdle()
    expect(ric).toHaveBeenCalledOnce()
    cancel()
    expect(cic).toHaveBeenCalledWith(7)
  })

  it('falls back to a short timer where there is no idle callback', () => {
    vi.stubGlobal('requestIdleCallback', undefined)
    const timer = vi.spyOn(globalThis, 'setTimeout')
    const clear = vi.spyOn(globalThis, 'clearTimeout')

    const cancel = preloadScreensWhenIdle()
    expect(timer).toHaveBeenCalledWith(expect.any(Function), 2000)
    cancel()
    expect(clear).toHaveBeenCalled()
  })
})

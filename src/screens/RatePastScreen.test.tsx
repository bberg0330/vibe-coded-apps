import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { RatePastScreen } from './RatePastScreen'
import { setNavigation } from '../hooks/useScrollRestoration'
import { PROFILES } from '../data/profiles'
import type { Rating, WatchEntry } from '../types'

const film = (id: number, title: string, extra: Partial<WatchEntry> = {}): WatchEntry => ({
  watchedAt: null, discoveredVia: null,
  movie: { tmdbId: id, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null }, ...extra,
})

/** Holds ratings like the store would, so Previous shows the saved answer. */
function Harness({ films, onRate = vi.fn(), onSkip = vi.fn(), onDone = vi.fn() }: {
  films: WatchEntry[]; onRate?: (w: WatchEntry, r: Rating | null) => void; onSkip?: (w: WatchEntry) => void; onDone?: () => void
}) {
  const [saved, setSaved] = useState<Record<number, Rating>>({})
  return (
    <RatePastScreen
      films={films.map((f) => (saved[f.movie.tmdbId] ? { ...f, ratings: { ...f.ratings, laura: saved[f.movie.tmdbId] } } : f))}
      me="laura"
      profiles={PROFILES}
      onRate={(w, r) => {
        onRate(w, r)
        setSaved((s) => { const n = { ...s }; if (r) n[w.movie.tmdbId] = r; else delete n[w.movie.tmdbId]; return n })
      }}
      onSkip={onSkip}
      onDone={onDone}
      isPending={() => false}
    />
  )
}

describe('RatePastScreen', () => {
  const films = [film(1, 'Heat', { ratings: { brian: 'up' } }), film(2, 'The Heat'), film(3, 'Heathers')]

  it('shows one film at a time and moves on after a rating', () => {
    const onRate = vi.fn()
    render(<Harness films={films} onRate={onRate} />)
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeTruthy()
    expect(screen.getByText('1 of 3')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Loved it' }))
    expect(onRate).toHaveBeenCalledWith(expect.objectContaining({ movie: expect.objectContaining({ tmdbId: 1 }) }), 'love')
    expect(screen.getByRole('heading', { name: 'The Heat' })).toBeTruthy()
    expect(screen.getByText('2 of 3')).toBeTruthy()
  })

  it('Didn’t watch is an answer: it saves and moves on, and is not a skip', () => {
    const onRate = vi.fn(); const onSkip = vi.fn()
    render(<Harness films={films} onRate={onRate} onSkip={onSkip} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Didn’t watch' }))
    expect(onRate).toHaveBeenCalledWith(expect.objectContaining({ movie: expect.objectContaining({ tmdbId: 1 }) }), 'notWatched')
    expect(onSkip).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'The Heat' })).toBeTruthy()
  })

  it('← Previous shows Didn’t watch selected', () => {
    render(<Harness films={films} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Didn’t watch' }))
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
    expect(screen.getByRole('radio', { name: 'Didn’t watch' })).toHaveAttribute('aria-checked', 'true')
  })

  it('hides the other rating until you answer, then shows it on Previous', () => {
    render(<Harness films={films} />)
    expect(screen.queryByText(/Brian/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Liked it' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/Brian: 👍 Liked it/)).toBeTruthy()
  })

  it('Skip marks an unrated film and moves on; Previous is disabled on the first film', () => {
    const onSkip = vi.fn()
    render(<Harness films={films} onSkip={onSkip} />)
    expect((screen.getByRole('button', { name: '← Previous' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(onSkip).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'The Heat' })).toBeTruthy()
  })

  it('ends with That’s a wrap and the number rated', () => {
    const onDone = vi.fn()
    render(<Harness films={films.slice(0, 2)} onDone={onDone} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.getByRole('heading', { name: 'That’s a wrap' })).toBeTruthy()
    expect(screen.getByText('You rated 1 film')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalled()
  })

  it('tapping your answer again on Previous clears it and stays put', () => {
    const onRate = vi.fn()
    render(<Harness films={films} onRate={onRate} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    expect(onRate).toHaveBeenLastCalledWith(expect.anything(), null)
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeTruthy()
  })

  it('a sweep of only skips still says how many you rated', () => {
    render(<Harness films={films.slice(0, 1)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.getByText('You rated 0 films')).toBeTruthy()
  })

  it('shows That’s a wrap straight away when there is nothing to rate', () => {
    render(<Harness films={[]} />)
    expect(screen.getByRole('heading', { name: 'That’s a wrap' })).toBeTruthy()
    expect(screen.getByText('Nothing left to rate')).toBeTruthy()
  })
})

describe('RatePastScreen scroll restoration', () => {
  afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })

  it('going back restores where the screen was scrolled', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    sessionStorage.setItem('mn.scroll:rate-past', '310')
    setNavigation('back')
    render(<Harness films={[film(1, 'Heat')]} />)
    expect(scrollTo).toHaveBeenLastCalledWith(0, 310)
  })
})

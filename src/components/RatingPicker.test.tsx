import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RatingPicker } from './RatingPicker'
import { MarkWatchedSheet } from './MarkWatchedSheet'
import { PROFILES } from '../data/profiles'
import type { Movie } from '../types'

describe('RatingPicker', () => {
  it('names each option and reports the tapped rating', async () => {
    const onChange = vi.fn()
    render(<RatingPicker label="Your rating of Heat" value={undefined} onChange={onChange} allowNotWatched />)
    const group = screen.getByRole('radiogroup', { name: 'Your rating of Heat' })
    expect(group).toBeInTheDocument()
    expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Didn’t like it', 'Liked it', 'Loved it', 'Didn’t watch'])
    await userEvent.click(screen.getByRole('radio', { name: 'Loved it' }))
    expect(onChange).toHaveBeenCalledWith('love')
  })

  it('tapping the selected option clears it', async () => {
    const onChange = vi.fn()
    render(<RatingPicker label="r" value="up" onChange={onChange} />)
    expect(screen.getByRole('radio', { name: 'Liked it' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })
})

describe('MarkWatchedSheet: whose pick and rating', () => {
  const movie = { tmdbId: 1, title: 'Heat', year: 1995, posterPath: null } as Movie
  const noop = () => {}

  it('with `pick`, asks Whose pick? and the header says Close', async () => {
    const onSelect = vi.fn()
    render(<MarkWatchedSheet movie={movie} tonightTicked onTonight={noop} onEarlier={noop} onClose={noop}
      pick={{ profiles: PROFILES, selected: PROFILES[0].id, onSelect }} />)
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: PROFILES[0].name })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: PROFILES[1].name }))
    expect(onSelect).toHaveBeenCalledWith(PROFILES[1].id)
  })

  it('with `rating`, shows the optional rating row; without either, it is unchanged', () => {
    const { unmount } = render(<MarkWatchedSheet movie={movie} onTonight={noop} onEarlier={noop} onClose={noop}
      rating={{ value: undefined, onChange: noop }} />)
    expect(screen.getByRole('radiogroup', { name: 'How was Heat? (optional)' })).toBeInTheDocument()
    unmount()
    render(<MarkWatchedSheet movie={movie} onTonight={noop} onEarlier={noop} onClose={noop} />)
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByText('Whose pick?')).not.toBeInTheDocument()
  })
})

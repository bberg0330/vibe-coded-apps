import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RatingPicker } from './RatingPicker'
import { MarkWatchedSheet } from './MarkWatchedSheet'
import { PickOption } from './PickOption'
import { RatingOption } from './RatingOption'
import { HistoryMenu } from './HistoryMenu'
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

  it('marks a full-width picker with Didn’t watch so the emoji keep their width', () => {
    const { container } = render(<RatingPicker fill allowNotWatched label="r" value={undefined} onChange={vi.fn()} />)
    expect(container.querySelector('.rating-picker')).toHaveClass('fill', 'with-not-watched')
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

describe('PickOption and RatingOption', () => {
  it('PickOption is a named radio with its state', async () => {
    const onSelect = vi.fn()
    render(<PickOption name="Laura" selected onSelect={onSelect} />)
    const r = screen.getByRole('radio', { name: 'Laura' })
    expect(r).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(r)
    expect(onSelect).toHaveBeenCalled()
  })
  it('RatingOption without a glyph is the text kind', () => {
    render(<RatingOption label="Didn’t watch" selected={false} onSelect={() => {}} />)
    expect(screen.getByRole('radio', { name: 'Didn’t watch' })).toHaveClass('text-only')
  })
})

describe('HistoryMenu: Change whose pick', () => {
  it('shows the row only when handled', async () => {
    const onChangePick = vi.fn()
    const { unmount } = render(<HistoryMenu onChangePick={onChangePick} onDelete={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Change whose pick' }))
    expect(onChangePick).toHaveBeenCalled()
    unmount()
    render(<HistoryMenu onDelete={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Change whose pick' })).not.toBeInTheDocument()
  })

  it('reads "Add who picked" when the watch has no pick', async () => {
    const onChangePick = vi.fn()
    render(<HistoryMenu onChangePick={onChangePick} hasPick={false} onDelete={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add who picked' }))
    expect(onChangePick).toHaveBeenCalled()
  })
})

describe('MarkWatchedSheet: pick only', () => {
  it('asks only whose pick, with no Tonight / Some time ago', () => {
    render(<MarkWatchedSheet movie={{ tmdbId: 1, title: 'Heat', year: 1995, posterPath: null } as never} showWhen={false}
      onTonight={() => {}} onEarlier={() => {}} onClose={() => {}}
      pick={{ profiles: PROFILES, selected: PROFILES[0].id, onSelect: () => {} }} />)
    expect(screen.getByRole('dialog', { name: 'Whose pick was it?' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Some time ago' })).not.toBeInTheDocument()
  })

  it('`help` replaces the whose-turn hint', () => {
    render(<MarkWatchedSheet movie={{ tmdbId: 1, title: 'Heat', year: 1995, posterPath: null } as never} showWhen={false}
      onTonight={() => {}} onEarlier={() => {}} onClose={() => {}}
      pick={{ profiles: PROFILES, selected: undefined, hint: 'Laura’s turn', help: 'No pick was recorded for this night. Saves straight away.', onSelect: () => {} }} />)
    expect(screen.getByText('No pick was recorded for this night. Saves straight away.')).toBeInTheDocument()
    expect(screen.queryByText('Laura’s turn')).not.toBeInTheDocument()
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
  })
})

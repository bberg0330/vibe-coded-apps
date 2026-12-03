import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WatchlistControls } from './WatchlistControls'
import { DEFAULT_VIEW } from '../data/watchlistView'
import { PROFILES } from '../data/profiles'

describe('WatchlistControls', () => {
  it('labels both chip rows, and names each group by its label', () => {
    render(
      <WatchlistControls
        view={DEFAULT_VIEW} profiles={PROFILES} shown={2} total={2} filtered={false}
        onChange={vi.fn()} onOpenSort={vi.fn()} onOpenGenre={vi.fn()} onClearFilters={vi.fn()}
      />,
    )
    expect(screen.getByRole('group', { name: 'Added by' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filter' })).toBeInTheDocument()
  })
})

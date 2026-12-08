import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { YourYearCard } from './YourYearCard'
import { RewindScreen } from '../screens/RewindScreen'

describe('YourYearCard', () => {
  it('shows the year, films and hours, and opens', async () => {
    const onOpen = vi.fn()
    render(<YourYearCard year={2026} films={1} minutes={150} onOpen={onOpen} />)
    await userEvent.click(screen.getByRole('button', { name: /Your 2026.*1 film · 3 hours/ }))
    expect(onOpen).toHaveBeenCalledOnce()
  })
})

describe('RewindScreen Your year card', () => {
  it('is hidden with no dated movie nights', () => {
    const undated = [{ watchedAt: null, movie: { tmdbId: 1, title: 'A', year: 2000, posterPath: null, tomatometer: null, popcornmeter: null }, discoveredVia: null }]
    render(<RewindScreen onOpenYear={vi.fn()} history={undated} onOpenYourYear={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Your \d{4}/ })).toBeNull()
  })
})

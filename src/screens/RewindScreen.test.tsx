import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RewindScreen } from './RewindScreen'
import { setNavigation } from '../hooks/useScrollRestoration'
import { getRewindYears } from '../api/rewind'
import { watchCount } from '../data/history'

vi.mock('../api/rewind', () => ({ getRewindYears: vi.fn() }))
vi.mock('../data/history', () => ({ watchCount: vi.fn() }))

beforeEach(() => vi.clearAllMocks())
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })

describe('RewindScreen', () => {
  it('counts a watched film that dropped out of the list, never past the list size', async () => {
    // 1 and 9 watched; 9 dropped out of 2026's list on a rebuild.
    vi.mocked(watchCount).mockImplementation((id) => (id === 1 || id === 9 ? 1 : 0))
    vi.mocked(getRewindYears).mockResolvedValue([
      { year: 2026, ids: [1, 2, 3], formerIds: [9] },
      { year: 2025, ids: [1], formerIds: [9] },
    ])
    render(<RewindScreen onOpenYear={() => {}} />)
    expect(await screen.findByText('2 of 3 watched')).toBeInTheDocument()
    expect(screen.getByText('1 of 1 watched')).toBeInTheDocument()
  })

  it('says when no years are ready yet', async () => {
    vi.mocked(getRewindYears).mockResolvedValue([])
    render(<RewindScreen onOpenYear={() => {}} />)
    expect(await screen.findByText(/Coming soon: your first year/)).toBeInTheDocument()
  })

  it('going back restores where the years were scrolled, once they load', async () => {
    vi.mocked(watchCount).mockReturnValue(0)
    vi.mocked(getRewindYears).mockResolvedValue([{ year: 2026, ids: [1], formerIds: [] }])
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    sessionStorage.setItem('mn.scroll:rewind', '420')
    setNavigation('back')
    render(<RewindScreen onOpenYear={() => {}} />)
    await screen.findByText('0 of 1 watched')
    expect(scrollTo).toHaveBeenLastCalledWith(0, 420)
  })
})

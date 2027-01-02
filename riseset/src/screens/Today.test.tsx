import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { item, testWeek } from '../test/week'
import { Today } from './Today'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const week = testWeek
const morning = new Date(2026, 11, 9, 8, 0)
const night = new Date(2026, 11, 9, 21, 0)
const props = { onWeekChanged: () => {}, onAddProducts: () => {} }

describe('Today', () => {
  afterEach(() => api.mockReset())

  it('shows the morning routine with its Why card', () => {
    render(<Today week={week()} now={morning} {...props} />)
    expect(screen.getByText('WEDNESDAY 9 · MORNING')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Good morning' })).toBeInTheDocument()
    expect(screen.getByText('3 steps · about 4 minutes')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Why this morning' })).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
    expect(screen.getByText('Tonight: recovery night · 2 steps')).toBeInTheDocument()
  })

  it('shows tonight’s routine in the evening', () => {
    render(<Today week={week()} now={night} {...props} />)
    expect(screen.getByRole('heading', { name: 'Recovery night' })).toBeInTheDocument()
    expect(screen.getByText('This morning: 3 steps')).toBeInTheDocument()
  })

  it('ticks a step, saves it, and rolls back if saving fails', async () => {
    api.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('No connection.'))
    render(<Today week={week()} now={morning} {...props} />)
    const step = screen.getByRole('checkbox', { name: /Gentle gel cleanser/ })
    fireEvent.click(step)
    expect(step).toHaveAttribute('aria-checked', 'true')
    expect(api).toHaveBeenCalledWith('checks', { method: 'POST', body: { day: '2026-12-09', routine: 'morning', shelfItemId: 'c', done: true } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Vitamin C/ }))
    await screen.findByRole('alert')
    expect(screen.getByRole('checkbox', { name: /Vitamin C/ })).toHaveAttribute('aria-checked', 'false')
  })

  it('folds a finished routine into one row, and shows the steps again on request', () => {
    const checked = ['c', 'v', 's'].map((id) => ({ routine: 'morning' as const, shelfItemId: id }))
    render(<Today week={week({ checked })} now={morning} {...props} />)
    expect(screen.getByText('All done for this morning')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show steps' }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('previews tonight and comes back', () => {
    render(<Today week={week()} now={morning} {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(screen.getByRole('heading', { name: 'Recovery night' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Good morning' })).toBeInTheDocument()
  })

  it('opens the Why sheet for a step', () => {
    render(<Today week={week()} now={morning} {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Why Vitamin C 10%' }))
    const sheet = screen.getByRole('dialog', { name: 'Vitamin C 10%' })
    expect(within(sheet).getByText('How to apply')).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('treats a vitamin C moisturiser and sunscreen as everyday steps', () => {
    const steps = [item('C cream', 'moisturise', 'vitamin_c'), item('C sunscreen', 'protect', 'vitamin_c')]
    render(<Today week={week({ morning: steps })} now={morning} {...props} />)
    expect(screen.getByText('2 steps · about 2 minutes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Why C cream' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Why C sunscreen' }))
    expect(screen.getByText('Shields skin from the sun’s UV through the day.')).toBeInTheDocument()
  })

  it('links the Why sheet to the article for the step, closing the sheet', () => {
    const onOpenArticle = vi.fn()
    render(<Today week={week()} now={morning} {...props} onOpenArticle={onOpenArticle} />)
    fireEvent.click(screen.getByRole('button', { name: 'Why Vitamin C 10%' }))
    fireEvent.click(screen.getByRole('button', { name: 'Read more: Vitamin C in the morning' }))
    expect(onOpenArticle).toHaveBeenCalledWith('vitamin-c')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('notes a skipped active night, without asking about skin, and remembers the dismissal', () => {
    localStorage.clear()
    const w = week({ lastNight: { ...week().lastNight, kind: 'active', activeName: 'Retinal serum 0.1%', activeDone: false } })
    const { unmount } = render(<Today week={w} now={morning} {...props} />)
    expect(screen.getByText('You skipped last night')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Skin check-in' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('You skipped last night')).toBeNull()
    unmount()
    render(<Today week={w} now={morning} {...props} />)
    expect(screen.queryByText('You skipped last night')).toBeNull()
  })

  it('asks how skin feels after a used active night, and says how long recovery lasts', async () => {
    const onWeekChanged = vi.fn()
    api.mockResolvedValue({})
    const w = week({ lastNight: { ...week().lastNight, kind: 'active', activeName: 'Retinal serum 0.1%', activeDone: true } })
    render(<Today week={w} now={morning} onWeekChanged={onWeekChanged} onAddProducts={() => {}} />)
    expect(screen.queryByText('You skipped last night')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Red' }))
    expect(api).toHaveBeenCalledWith('skin', { method: 'POST', body: { feeling: 'red' } })
    expect(await screen.findByText('Thanks. Recovery nights through Friday.')).toBeInTheDocument()
    await waitFor(() => expect(onWeekChanged).toHaveBeenCalled())
  })

  it('counts recovery from tomorrow when tonight’s active is already used', async () => {
    api.mockResolvedValue({})
    const lastNight = { ...week().lastNight, kind: 'active' as const, activeName: 'Retinal serum 0.1%', activeDone: true }
    render(<Today week={week({ lastNight, changesOn: '2026-12-10' })} now={morning} {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Red' }))
    expect(await screen.findByText('Thanks. Recovery nights through Saturday.')).toBeInTheDocument()
  })

  it.each([true, false])('asks nothing about last night while skin is resting (active used: %s)', (activeDone) => {
    localStorage.clear()
    const lastNight = { ...week().lastNight, kind: 'active' as const, activeName: 'Retinal serum 0.1%', activeDone }
    render(<Today week={week({ lastNight, recovery: { through: '2026-12-11', canUndo: true } })} now={morning} {...props} />)
    expect(screen.queryByText('You skipped last night')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Skin check-in' })).toBeNull()
  })

  it('shows the empty state when nothing is scheduled', () => {
    const onAddProducts = vi.fn()
    const empty = week({ morning: [], nights: week().nights.map((n) => ({ ...n, kind: 'recovery' as const, active: null, steps: [] })) })
    render(<Today week={empty} now={morning} onWeekChanged={() => {}} onAddProducts={onAddProducts} />)
    expect(screen.getByRole('heading', { name: 'Nothing to do yet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add products' }))
    expect(onAddProducts).toHaveBeenCalled()
  })

  it('shows the week 1 check-in card on day 7 and hides it until tomorrow on Not now', () => {
    localStorage.clear()
    const checkins = { startedOn: '2026-12-02', answered: [] }
    const { unmount } = render(<Today week={week()} now={morning} checkins={checkins} {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('heading', { name: /One week in/ })).not.toBeInTheDocument()
    unmount()
    render(<Today week={week()} now={morning} checkins={checkins} {...props} />)
    expect(screen.queryByRole('heading', { name: /One week in/ })).not.toBeInTheDocument()
    localStorage.clear()
  })

  it('shows no check-in card once it is answered', () => {
    render(<Today week={week()} now={night} checkins={{ startedOn: '2026-12-02', answered: ['week1'] }} {...props} />)
    expect(screen.queryByRole('heading', { name: /weeks? in/ })).not.toBeInTheDocument()
  })
})

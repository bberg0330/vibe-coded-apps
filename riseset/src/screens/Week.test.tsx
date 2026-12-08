import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { activeNight, recoveryNight, retinal, testWeek } from '../test/week'
import { Week } from './Week'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const props = { onWeekChanged: () => {}, onGoToShelf: () => {} }
const nights = () => within(screen.getByRole('list', { name: 'Nights' })).getAllByRole('button')

describe('Week', () => {
  afterEach(() => api.mockReset())

  it('shows the seven nights with tonight and a used past night', () => {
    const w = testWeek()
    w.nights[1] = { ...w.nights[1], activeDone: true }
    render(<Week week={w} skinType="combination" {...props} />)
    expect(screen.getByText('Built from your shelf for combination skin')).toBeInTheDocument()
    expect(nights()).toHaveLength(7)
    expect(nights()[2]).toHaveAttribute('aria-current', 'date')
    expect(within(nights()[1]).getByRole('img', { name: 'Used' })).toBeInTheDocument()
    expect(within(nights()[4]).queryByRole('img', { name: 'Used' })).toBeNull()
    expect(screen.getByText('Fri · Retinoid')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Skin feeling irritated?' })).toBeInTheDocument()
  })

  it('opens a future night read-only, and lets tonight be ticked', async () => {
    api.mockResolvedValue({})
    const onWeekChanged = vi.fn()
    render(<Week week={testWeek()} {...props} onWeekChanged={onWeekChanged} />)
    fireEvent.click(nights()[4])
    let sheet = screen.getByRole('dialog', { name: 'Retinoid night' })
    expect(within(sheet).getByText('FRIDAY 11 · NIGHT')).toBeInTheDocument()
    expect(within(sheet).queryAllByRole('checkbox')).toHaveLength(0)
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }))
    fireEvent.click(nights()[2])
    sheet = screen.getByRole('dialog', { name: 'Recovery night' })
    expect(within(sheet).getByRole('heading', { name: 'Why tonight' })).toBeInTheDocument()
    fireEvent.click(within(sheet).getAllByRole('checkbox')[0])
    await waitFor(() => expect(api).toHaveBeenCalledWith('checks', { method: 'POST', body: { day: '2026-12-09', routine: 'night', shelfItemId: 'c', done: true } }))
    expect(onWeekChanged).toHaveBeenCalled()
  })

  it('adjusts: an irritated answer shows what changed once the week reloads', async () => {
    api.mockResolvedValue({})
    const onWeekChanged = vi.fn()
    const w = testWeek({ ahead: [activeNight('2026-12-09', retinal), recoveryNight('2026-12-10'), activeNight('2026-12-11', retinal), recoveryNight('2026-12-12'), recoveryNight('2026-12-13'), activeNight('2026-12-14', retinal), recoveryNight('2026-12-15')] })
    const { rerender } = render(<Week week={w} {...props} onWeekChanged={onWeekChanged} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adjust' }))
    const sheet = screen.getByRole('dialog', { name: 'How does your skin feel?' })
    expect(within(sheet).getByRole('button', { name: 'Adjust my week' })).toBeDisabled()
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Red or stinging' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Adjust my week' }))
    await waitFor(() => expect(onWeekChanged).toHaveBeenCalled())
    expect(api).toHaveBeenCalledWith('skin', { method: 'POST', body: { feeling: 'red' } })
    const after = { ...w, checkinToday: 'red' as const, recovery: { through: '2026-12-11', canUndo: true }, ahead: w.ahead.map((n, i) => (i < 3 ? recoveryNight(n.date) : n)) }
    rerender(<Week week={after} {...props} onWeekChanged={onWeekChanged} />)
    expect(screen.getByRole('heading', { name: 'Taking it easy for a few nights' })).toBeInTheDocument()
    expect(screen.getAllByText('Retinoid → recovery night')).toHaveLength(2)
    expect(screen.getByText('Retinoid is back, if your skin feels calm')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.getByRole('heading', { name: 'Recovery nights through Fri' })).toBeInTheDocument()
  })

  it('offers Undo only on the day of the check-in, calls DELETE, and links to overdoing actives', async () => {
    api.mockResolvedValue({})
    const onWeekChanged = vi.fn()
    const onOpenArticle = vi.fn()
    const { rerender } = render(<Week week={testWeek({ recovery: { through: '2026-12-11', canUndo: false } })} {...props} />)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    rerender(<Week week={testWeek({ recovery: { through: '2026-12-11', canUndo: false } })} {...props} onOpenArticle={onOpenArticle} />)
    fireEvent.click(screen.getByRole('button', { name: 'Signs you’re overdoing actives ›' }))
    expect(onOpenArticle).toHaveBeenCalledWith('overdoing')
    rerender(<Week week={testWeek({ checkinToday: 'red', recovery: { through: '2026-12-11', canUndo: true } })} {...props} onWeekChanged={onWeekChanged} />)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(onWeekChanged).toHaveBeenCalled())
    expect(api).toHaveBeenCalledWith('skin', { method: 'DELETE' })
  })

  it('thanks a calm answer and keeps the plan', () => {
    render(<Week week={testWeek({ checkinToday: 'fine' })} {...props} />)
    expect(screen.getByRole('heading', { name: 'Thanks.' })).toBeInTheDocument()
    expect(screen.getByText('Your week stays as planned.')).toBeInTheDocument()
  })

  it('a week with no actives points to Shelf, without Adjust', () => {
    const onGoToShelf = vi.fn()
    const quiet = testWeek({ shelfHasNightActives: false, nights: testWeek().nights.map((n) => recoveryNight(n.date)) })
    render(<Week week={quiet} {...props} onGoToShelf={onGoToShelf} />)
    expect(screen.getByText('Wed · Simple night')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adjust' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Shelf' }))
    expect(onGoToShelf).toHaveBeenCalled()
  })
})

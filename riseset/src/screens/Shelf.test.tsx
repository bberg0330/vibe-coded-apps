import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import type { PlanContext, ShelfRow } from '../lib/shelf'
import { Shelf } from './Shelf'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const row = (over: Partial<ShelfRow> & Pick<ShelfRow, 'id' | 'step' | 'name'>): ShelfRow => ({
  productId: null, brand: 'Brand', activeClass: null, usage: 'auto', inUse: true, ...over,
})
const plan: PlanContext = { pregnant: false, today: new Date(2026, 11, 9), changesOn: '2026-12-09', pausedThrough: null }
const shelf = [
  row({ id: 'c', step: 'cleanse', name: 'Gentle gel cleanser' }),
  row({ id: 'm', step: 'moisturise', name: 'Ceramide cream' }),
  row({ id: 's', step: 'protect', name: 'SPF 50 fluid' }),
  row({ id: 'p', step: 'other', name: 'Spot patch', usage: 'as_needed' }),
]

describe('Shelf', () => {
  it('shows the empty state with one way to add', () => {
    const onAdd = vi.fn()
    render(<Shelf shelf={[]} plan={plan} onAdd={onAdd} onChanged={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Start with what you own' })).toBeInTheDocument()
    expect(screen.queryByText(/barcode/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add your first product' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('groups products by step with a schedule pill', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} onChanged={() => {}} />)
    expect(screen.getByText('4 products. Tap one to change it.')).toBeInTheDocument()
    const cleanse = screen.getByRole('region', { name: 'Cleanse' })
    expect(within(cleanse).getByText('Gentle gel cleanser')).toBeInTheDocument()
    expect(within(cleanse).getByText('Daily')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Add-ons' })).getByText('As needed')).toBeInTheDocument()
  })

  it('ends with a Send feedback row that opens the feedback sheet', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} onChanged={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Send feedback/ }))
    expect(screen.getByRole('dialog', { name: 'Send feedback' })).toBeInTheDocument()
  })

  it('filters to morning products', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} onChanged={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Morning' }))
    expect(screen.getByText('SPF 50 fluid')).toBeInTheDocument()
    expect(screen.queryByText('Spot patch')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add-ons' }))
    expect(screen.getByText('Spot patch')).toBeInTheDocument()
    expect(screen.queryByText('SPF 50 fluid')).toBeNull()
  })
})

describe('Shelf: changing a product', () => {
  afterEach(() => api.mockReset())
  const retinal = row({ id: 'r', step: 'treat', name: 'Retinal serum', activeClass: 'retinoid' })
  const other = row({ id: 'o', step: 'treat', name: 'Crystal Retinal', activeClass: 'retinoid' })
  const retired = { ...other, inUse: false, retiredOn: '2026-11-01' }

  /** Shelf with its state held the way App holds it. */
  function Harness({ start, pregnant = false }: { start: ShelfRow[]; pregnant?: boolean }) {
    const [items, setItems] = useState(start)
    return <Shelf shelf={items} plan={{ ...plan, pregnant }} onAdd={() => {}} onChanged={setItems} tabs={<nav aria-label="Main" />} />
  }
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  const lastCall = (body: unknown, id: string) => expect(api).toHaveBeenLastCalledWith(`shelf?id=${id}`, { method: 'PATCH', body })

  it('retires a product, and puts focus on its row in Retired', async () => {
    render(<Harness start={[...shelf, retinal]} />)
    press(/^Retinal serum, Brand/)
    const sheet = screen.getByRole('dialog', { name: 'Retinal serum' })
    expect(within(sheet).getByText('Brand · Tue · Fri')).toBeInTheDocument()
    expect(within(sheet).getByText(/^Finished it, or taking a break\?/)).toBeInTheDocument()
    api.mockResolvedValueOnce({ item: { ...retinal, inUse: false, retiredOn: '2026-12-09' } })
    press('Retire it')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    lastCall({ inUse: false }, 'r')
    expect(within(screen.getByRole('region', { name: 'Retired' })).getByRole('button', { name: 'Retinal serum, Brand, Retired' })).toHaveFocus()
    expect(screen.getByText('4 products. Tap one to change it.')).toBeInTheDocument()
    press('Night')
    expect(screen.queryByText('Retinal serum')).toBeNull()
  })

  it('closes without saving, back on the row', () => {
    render(<Harness start={[...shelf, retinal]} />)
    press(/^Retinal serum/)
    press('Close')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /^Retinal serum/ })).toHaveFocus()
    expect(api).not.toHaveBeenCalled()
  })

  it('keeps the sheet open when a save fails, and tries again', async () => {
    render(<Harness start={[...shelf, retired]} />)
    press(/^Crystal Retinal/)
    expect(screen.getByText('It’s out of your week. Bring it back to use it again.')).toBeInTheDocument()
    api.mockRejectedValueOnce(new Error('offline'))
    press('Bring it back')
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save that. Nothing has changed, so try again.')
    api.mockResolvedValueOnce({ shelf: [...shelf, retired] }).mockResolvedValueOnce({ item: { ...other, startedOn: '2026-12-09' } })
    press('Bring it back')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    lastCall({ inUse: true, usage: 'auto' }, 'o')
    expect(screen.queryByRole('region', { name: 'Retired' })).toBeNull()
  })

  it('schedules a product kept off the week, and brings one back to be scheduled', async () => {
    const off = { ...other, usage: 'not_scheduled' as const }
    const { unmount } = render(<Harness start={[...shelf, off]} />)
    press(/^Crystal Retinal/)
    api.mockResolvedValueOnce({ item: other })
    press('Schedule it')
    await waitFor(() => lastCall({ inUse: true, usage: 'auto' }, 'o'))
    unmount()
    render(<Harness start={[...shelf, { ...off, inUse: false }]} />)
    press(/^Crystal Retinal/)
    api.mockResolvedValueOnce({ item: other })
    press('Bring it back')
    await waitFor(() => lastCall({ inUse: true, usage: 'auto' }, 'o'))
  })

  it('schedules a product brought back, whatever kept it off the week', async () => {
    render(<Harness start={[...shelf, { ...retired, usage: 'morning' }]} />)
    press(/^Crystal Retinal/)
    api.mockResolvedValueOnce({ item: other })
    press('Bring it back')
    await waitFor(() => lastCall({ inUse: true, usage: 'auto' }, 'o'))
  })

  it('keeps the sheet up if the browser closes it while saving', async () => {
    render(<Harness start={[...shelf, retinal]} />)
    press(/^Retinal serum/)
    let fail = (_: Error) => {}
    api.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    press('Retire it')
    const sheet = screen.getByRole<HTMLDialogElement>('dialog')
    const showModal = vi.fn()
    sheet.showModal = showModal
    fireEvent(sheet, new Event('close'))
    expect(showModal).toHaveBeenCalled()
    fail(new Error('offline'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('only offers Retire for a retinoid during pregnancy', () => {
    render(<Harness start={[...shelf, { ...other, usage: 'not_scheduled' }]} pregnant />)
    press(/^Crystal Retinal/)
    expect(screen.getByText('It’s on your shelf but not in your week.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schedule it' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Retire it' })).toBeInTheDocument()
  })

  it('explains when a retinoid and a BHA take both nights', () => {
    const bha = row({ id: 'b', step: 'treat', name: 'BHA liquid', activeClass: 'bha' })
    render(<Harness start={[...shelf, retinal, bha, row({ id: 'a', step: 'treat', name: 'Lactic acid', activeClass: 'aha' })]} />)
    press(/^Lactic acid/)
    expect(screen.getByText('Your two active nights already go to a retinoid and a BHA. Retire one of them to make room.')).toBeInTheDocument()
  })

  it('stays on the Shelf when everything is retired', () => {
    render(<Harness start={[retired]} />)
    expect(screen.getByText('0 products. Tap one to change it.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Retired' })).toBeInTheDocument()
  })

  describe('when another of its kind is scheduled', () => {
    const bringBack = () => {
      render(<Harness start={[...shelf, retinal, retired]} />)
      press(/^Crystal Retinal/)
      press('Bring it back')
    }
    const option = (name: string) => screen.getByRole('radio', { name })

    it('asks first, in the Shelf’s words and without the tab bar, and swaps', async () => {
      bringBack()
      expect(api).not.toHaveBeenCalled()
      expect(screen.getByRole('heading', { name: 'You already have a retinoid' })).toHaveFocus()
      expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
      expect(screen.getByText('Retired')).toBeInTheDocument()
      expect(screen.getByText(/^Been a while\? Go gently\./)).toBeInTheDocument()
      expect(option('Use this one, retire the other')).toBeChecked()
      api.mockResolvedValueOnce({ item: { ...other, startedOn: '2026-12-09' } })
      press('Continue')
      await screen.findByRole('navigation', { name: 'Main' })
      lastCall({ inUse: true, usage: 'auto', retire: ['r'] }, 'o')
      expect(within(screen.getByRole('region', { name: 'Retired' })).getByText('Retinal serum')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /^Crystal Retinal/ })).toHaveFocus()
    })

    it('alternates, or puts it back unscheduled', async () => {
      bringBack()
      fireEvent.click(option('Alternate them on active nights'))
      expect(screen.getByRole('list', { name: 'Whose turn it is' })).toHaveTextContent('Crystal Retinal')
      api.mockRejectedValueOnce(new Error('offline'))
      press('Continue')
      await screen.findByRole('button', { name: 'Try again' })
      lastCall({ inUse: true, usage: 'auto' }, 'o')
      fireEvent.click(option('Put it back, but don’t schedule it yet'))
      api.mockResolvedValueOnce({ shelf: [...shelf, retinal, retired] }).mockResolvedValueOnce({ item: { ...other, usage: 'not_scheduled' } })
      press('Try again')
      await screen.findByRole('navigation', { name: 'Main' })
      lastCall({ inUse: true, usage: 'not_scheduled' }, 'o')
      expect(screen.getByRole('button', { name: 'Crystal Retinal, Brand, Not scheduled' })).toBeInTheDocument()
    })

    it('tries a swap again after the first one was saved but its answer was lost', async () => {
      bringBack()
      api.mockRejectedValueOnce(new Error('offline'))
      press('Continue')
      await screen.findByRole('button', { name: 'Try again' })
      api.mockResolvedValueOnce({ shelf: [{ ...retinal, inUse: false }, other] })
      press('Try again')
      await screen.findByRole('navigation', { name: 'Main' })
      expect(api).toHaveBeenLastCalledWith('me')
      expect(within(screen.getByRole('region', { name: 'Retired' })).getByText('Retinal serum')).toBeInTheDocument()
    })

    it('shows what was saved on Cancel after a lost answer', async () => {
      bringBack()
      api.mockRejectedValueOnce(new Error('offline'))
      press('Continue')
      await screen.findByRole('button', { name: 'Try again' })
      api.mockResolvedValueOnce({ shelf: [{ ...retinal, inUse: false }, other] })
      press('Cancel')
      expect(await screen.findByRole('button', { name: 'Retinal serum, Brand, Retired' })).toBeInTheDocument()
    })

    it('changes nothing on Cancel', () => {
      bringBack()
      press('Cancel')
      expect(api).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Crystal Retinal, Brand, Retired' })).toHaveFocus()
    })
  })
})

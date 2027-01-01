import { fireEvent, render, screen, within } from '@testing-library/react'
import type { PlanContext, ShelfRow } from '../lib/shelf'
import { Shelf } from './Shelf'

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
    render(<Shelf shelf={[]} plan={plan} onAdd={onAdd} />)
    expect(screen.getByRole('heading', { name: 'Start with what you own' })).toBeInTheDocument()
    expect(screen.queryByText(/barcode/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add your first product' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('groups products by step with a schedule pill', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} />)
    expect(screen.getByText('4 products. Your week is built from these.')).toBeInTheDocument()
    const cleanse = screen.getByRole('region', { name: 'Cleanse' })
    expect(within(cleanse).getByText('Gentle gel cleanser')).toBeInTheDocument()
    expect(within(cleanse).getByText('Daily')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Add-ons' })).getByText('As needed')).toBeInTheDocument()
  })

  it('ends with a Send feedback row that opens the feedback sheet', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Send feedback/ }))
    expect(screen.getByRole('dialog', { name: 'Send feedback' })).toBeInTheDocument()
  })

  it('filters to morning products', () => {
    render(<Shelf shelf={shelf} plan={plan} onAdd={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Morning' }))
    expect(screen.getByText('SPF 50 fluid')).toBeInTheDocument()
    expect(screen.queryByText('Spot patch')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add-ons' }))
    expect(screen.getByText('Spot patch')).toBeInTheDocument()
    expect(screen.queryByText('SPF 50 fluid')).toBeNull()
  })
})

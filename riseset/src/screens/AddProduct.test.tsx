import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Product, ShelfRow } from '../lib/shelf'
import { AddProduct, SEARCH_DELAY_MS } from './AddProduct'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const now = new Date(2026, 11, 9)
const basics: ShelfRow[] = (['cleanse', 'moisturise', 'protect'] as const).map((step) => ({
  id: step, productId: null, brand: null, name: step, step, activeClass: null, usage: 'auto', inUse: true,
}))
const retinal: Product = { id: 'p1', brand: 'Good Molecules', name: 'Retinal serum 0.1%', step: 'treat', activeClass: 'retinoid', keyIngredients: ['Squalane'], defaultUsage: 'auto' }
const saved = (over: Partial<ShelfRow>): ShelfRow => ({ id: 'new', productId: null, brand: null, name: 'x', step: 'treat', activeClass: null, usage: 'auto', inUse: true, ...over })

async function search(text: string) {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: text } })
}

describe('AddProduct', () => {
  afterEach(() => api.mockReset())

  it('searches once typing pauses and only shows the latest results', async () => {
    api.mockResolvedValue({ products: [retinal] })
    render(<AddProduct shelf={basics} pregnant={false} now={now} onAdded={() => {}} onClose={() => {}} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 're' } })
    await search('retinal')
    expect(api).not.toHaveBeenCalled()
    expect(await screen.findByText('Results for “retinal”')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, SEARCH_DELAY_MS))
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith('products?q=retinal')
  })

  it('adds a catalogue product and shows where it fits in the week', async () => {
    api.mockResolvedValueOnce({ products: [retinal] })
    const onAdded = vi.fn()
    const onClose = vi.fn()
    render(<AddProduct shelf={basics} pregnant={false} now={now} onAdded={onAdded} onClose={onClose} />)
    await search('retinal')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Retinal serum 0.1% by Good Molecules' }))
    expect(screen.getByText('Retinoid · active')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Every night' }))
    api.mockResolvedValueOnce({ item: saved({ productId: 'p1', name: 'Retinal serum', activeClass: 'retinoid', usage: 'night' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'night' } })
    expect(onAdded).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Looks good' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('says when a product starts next week', async () => {
    api.mockResolvedValueOnce({ products: [retinal] })
    render(<AddProduct shelf={basics} pregnant={false} now={new Date(2026, 11, 12)} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Retinal serum 0.1% by Good Molecules' }))
    api.mockResolvedValueOnce({ item: saved({ productId: 'p1', name: 'Retinal serum', activeClass: 'retinoid', startedOn: '2026-12-12' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(await screen.findByText(/^It starts next week\./)).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'The week it starts' })).toBeInTheDocument()
  })

  it('stops showing "Searching…" when the search fails', async () => {
    const { ApiError } = await vi.importActual<typeof import('../lib/api')>('../lib/api')
    api.mockRejectedValue(new ApiError('Riseset isn’t set up yet.', 503))
    render(<AddProduct shelf={basics} pregnant={false} now={now} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    expect(await screen.findByRole('alert')).toHaveTextContent('Riseset isn’t set up yet.')
    expect(screen.queryByText('Searching…')).toBeNull()
  })

  it('marks products already on the shelf instead of offering Add', async () => {
    api.mockResolvedValue({ products: [retinal] })
    render(<AddProduct shelf={[...basics, saved({ productId: 'p1' })]} pregnant={false} now={now} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    expect(await screen.findByText('On your shelf')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add Retinal/ })).toBeNull()
  })

  it('adds a product by name once it has a name and a step, then goes back', async () => {
    const onClose = vi.fn()
    render(<AddProduct shelf={basics} pregnant={false} now={now} onAdded={() => {}} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: /Can’t find it\?/ }))
    const add = screen.getByRole('button', { name: 'Add to shelf' })
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Night balm ' } })
    expect(add).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Moisturiser' }))
    expect(add).toBeEnabled()
    api.mockResolvedValueOnce({ item: saved({ name: 'Night balm', step: 'moisturise' }) })
    fireEvent.click(add)
    await act(async () => {})
    expect(api).toHaveBeenCalledWith('shelf', { method: 'POST', body: { custom: { name: 'Night balm', step: 'moisturise', activeClass: null } } })
    expect(onClose).toHaveBeenCalled()
  })

  it('shows the API error and keeps the form', async () => {
    const { ApiError } = await vi.importActual<typeof import('../lib/api')>('../lib/api')
    render(<AddProduct shelf={basics} pregnant={false} now={now} onAdded={() => {}} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Can’t find it\?/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Balm' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Moisturiser' }))
    api.mockRejectedValueOnce(new ApiError('Give the product a name (up to 120 characters).', 400))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Give the product a name')
    expect(screen.getByLabelText('Name')).toHaveValue('Balm')
  })
})

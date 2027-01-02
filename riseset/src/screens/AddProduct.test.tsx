import { act, fireEvent, render, screen } from '@testing-library/react'
import type { PlanContext, Product, ShelfRow } from '../lib/shelf'
import { AddProduct, SEARCH_DELAY_MS } from './AddProduct'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const plan: PlanContext = { pregnant: false, today: new Date(2026, 11, 9), changesOn: '2026-12-09', pauseStarts: [] }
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
    render(<AddProduct shelf={basics} plan={plan} onAdded={() => {}} onClose={() => {}} />)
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
    render(<AddProduct shelf={basics} plan={plan} onAdded={onAdded} onClose={onClose} />)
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

  it('only gives the vitamin C hint for a serum', async () => {
    const hint = 'Antioxidant. Best in the morning, under sunscreen.'
    for (const step of ['treat', 'protect'] as const) {
      api.mockResolvedValueOnce({ products: [{ ...retinal, step, activeClass: 'vitamin_c' }] })
      const { unmount } = render(<AddProduct shelf={basics} plan={plan} onAdded={() => {}} onClose={() => {}} />)
      await search('retinal')
      fireEvent.click(await screen.findByRole('button', { name: /^Add Retinal/ }))
      expect(screen.queryByText(hint) !== null).toBe(step === 'treat')
      unmount()
    }
  })

  it('says when a product starts next week', async () => {
    api.mockResolvedValueOnce({ products: [retinal] })
    render(<AddProduct shelf={basics} plan={{ ...plan, today: new Date(2026, 11, 12), changesOn: '2026-12-12' }} onAdded={() => {}} onClose={() => {}} />)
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
    render(<AddProduct shelf={basics} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    expect(await screen.findByRole('alert')).toHaveTextContent('Riseset isn’t set up yet.')
    expect(screen.queryByText('Searching…')).toBeNull()
  })

  it('marks products already on the shelf instead of offering Add', async () => {
    api.mockResolvedValue({ products: [retinal] })
    render(<AddProduct shelf={[...basics, saved({ productId: 'p1' })]} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    expect(await screen.findByText('On your shelf')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add Retinal/ })).toBeNull()
  })

  it('adds a product by name once it has a name and a step, then goes back', async () => {
    const onClose = vi.fn()
    render(<AddProduct shelf={basics} plan={plan} onAdded={() => {}} onClose={onClose} />)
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
    render(<AddProduct shelf={basics} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Can’t find it\?/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Balm' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Moisturiser' }))
    api.mockRejectedValueOnce(new ApiError('Give the product a name (up to 120 characters).', 400))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Give the product a name')
    expect(screen.getByLabelText('Name')).toHaveValue('Balm')
  })
})

describe('AddProduct when you already have one', () => {
  afterEach(() => api.mockReset())
  const owned = saved({ id: 'old', name: 'Retinol 0.3% cream', brand: 'Paula’s Choice', activeClass: 'retinoid' })
  const second = saved({ id: 'old2', name: 'Night retinol', activeClass: 'retinoid' })

  async function choose(shelf: ShelfRow[]) {
    const onAdded = vi.fn()
    const onClose = vi.fn()
    api.mockResolvedValueOnce({ products: [retinal] })
    render(<AddProduct shelf={shelf} plan={plan} onAdded={onAdded} onClose={onClose} />)
    await search('retinal')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Retinal serum 0.1% by Good Molecules' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    return { onAdded, onClose }
  }
  const option = (name: string) => screen.getByRole('radio', { name })
  const item = saved({ productId: 'p1', name: 'Retinal serum 0.1%', activeClass: 'retinoid', startedOn: '2026-12-09' })

  it('asks before saving, and swaps by default', async () => {
    const { onAdded } = await choose([...basics, owned])
    expect(screen.getByRole('heading', { name: 'You already have a retinoid' })).toBeInTheDocument()
    expect(screen.getByText('Paula’s Choice · in use')).toBeInTheDocument()
    expect(screen.getByText('Good Molecules · adding now')).toBeInTheDocument()
    expect(option('Use the new one, retire the old one')).toBeChecked()
    expect(api).toHaveBeenCalledTimes(1)
    api.mockResolvedValueOnce({ item })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'auto', retire: ['old'] } })
    expect(onAdded).toHaveBeenCalledWith([...basics, { ...owned, inUse: false, retiredOn: '2026-12-09' }, item])
  })

  it('previews whose turn it is when alternating', async () => {
    await choose([...basics, owned])
    expect(screen.queryByRole('list', { name: 'This week' })).toBeNull()
    fireEvent.click(option('Alternate them on active nights'))
    expect(screen.getByRole('list', { name: 'This week' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Whose turn it is' })).toHaveTextContent('Retinal serum 0.1%')
    api.mockResolvedValueOnce({ item })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Added to your shelf' })
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'auto' } })
  })

  it('keeps it off the schedule and goes straight back', async () => {
    const { onAdded, onClose } = await choose([...basics, owned])
    fireEvent.click(option('Add it, but don’t schedule it yet'))
    expect(screen.getByText(/It stays on your shelf as Not scheduled/)).toBeInTheDocument()
    expect(screen.queryByText(/New to your skin/)).toBeNull()
    api.mockResolvedValueOnce({ item: { ...item, usage: 'not_scheduled' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await act(async () => {})
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'not_scheduled' } })
    expect(onAdded).toHaveBeenCalledWith([...basics, owned, { ...item, usage: 'not_scheduled' }])
    expect(onClose).toHaveBeenCalled()
  })

  it('saves nothing on Cancel', async () => {
    const { onAdded, onClose } = await choose([...basics, owned])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api).toHaveBeenCalledTimes(1)
    expect(onAdded).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps the choice when a save fails, and tries again', async () => {
    const { onAdded } = await choose([...basics, owned])
    fireEvent.click(option('Alternate them on active nights'))
    api.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save that. Nothing has changed, so try again.')
    expect(option('Alternate them on active nights')).toBeChecked()
    expect(onAdded).not.toHaveBeenCalled()
    api.mockResolvedValueOnce({ shelf: [...basics, owned] }).mockResolvedValueOnce({ item })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'auto' } })
  })

  it('doesn’t add it twice when the first save worked but its answer was lost', async () => {
    const { onAdded } = await choose([...basics, owned])
    api.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
    const retired = { ...owned, inUse: false, retiredOn: '2026-12-09' }
    api.mockResolvedValueOnce({ shelf: [...basics, retired, item] })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
    expect(onAdded).toHaveBeenCalledWith([...basics, retired, item])
    expect(api.mock.calls.filter(([path]) => path === 'shelf')).toHaveLength(1)
  })

  it('tries again without a product another device has retired since', async () => {
    await choose([...basics, owned, second])
    api.mockRejectedValueOnce(new Error('400'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
    api.mockResolvedValueOnce({ shelf: [...basics, { ...owned, inUse: false }, second] }).mockResolvedValueOnce({ item })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('heading', { name: 'Added to your shelf' })
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'auto', retire: ['old2'] } })
  })

  it('opens clean, on its heading, after an earlier save failed', async () => {
    api.mockResolvedValueOnce({ products: [retinal] })
    render(<AddProduct shelf={[...basics, owned]} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    await search('retinal')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Retinal serum 0.1% by Good Molecules' }))
    fireEvent.click(option('Only when I need it'))
    api.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(option('Let Riseset schedule it'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(screen.getByRole('heading', { name: 'You already have a retinoid' })).toHaveFocus()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
  })

  it('retires all of them when two are already owned', async () => {
    await choose([...basics, owned, second])
    expect(screen.getByRole('heading', { name: 'You already have 2 retinoids' })).toBeInTheDocument()
    expect(screen.getByText('in use')).toBeInTheDocument()
    expect(option('Use the new one, retire the others')).toBeChecked()
    api.mockResolvedValueOnce({ item })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Added to your shelf' })
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { productId: 'p1', usage: 'auto', retire: ['old', 'old2'] } })
  })

  it('asks about a product added by name too', () => {
    render(<AddProduct shelf={[...basics, saved({ id: 'old', name: 'Acid', activeClass: 'aha' })]} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Can’t find it\?/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Glycolic toner' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Treatment or serum' }))
    fireEvent.click(screen.getByRole('radio', { name: 'AHA (glycolic or lactic acid)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
    expect(screen.getByRole('heading', { name: 'You already have an AHA' })).toBeInTheDocument()
    expect(screen.getByText('We never use two AHAs on the same night. Choose how to use them.')).toBeInTheDocument()
    expect(api).not.toHaveBeenCalled()
  })

  it('undoes a swap that was saved with its answer lost when the next try alternates', async () => {
    const { onAdded } = await choose([...basics, owned])
    api.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
    const back = { ...owned, startedOn: '2026-12-09' }
    api.mockResolvedValueOnce({ shelf: [...basics, { ...owned, inUse: false }, item] }).mockResolvedValueOnce({ item: back })
    fireEvent.click(option('Alternate them on active nights'))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
    expect(api).toHaveBeenLastCalledWith('shelf?id=old', { method: 'PATCH', body: { inUse: true } })
    expect(onAdded).toHaveBeenCalledWith([...basics, back, item])
  })

  describe('a retired product', () => {
    const retired = { ...item, id: 'back', inUse: false, usage: 'night' as const, retiredOn: '2026-11-01', startedOn: '2026-10-01' }
    const restored = { ...retired, inUse: true, usage: 'auto' as const, retiredOn: null, startedOn: '2026-12-09' }

    it('comes back instead of being added twice', async () => {
      api.mockResolvedValueOnce({ products: [retinal] })
      const onAdded = vi.fn()
      render(<AddProduct shelf={[retired, ...basics]} plan={plan} onAdded={onAdded} onClose={() => {}} />)
      await search('retinal')
      fireEvent.click(await screen.findByRole('button', { name: 'Add Retinal serum 0.1% by Good Molecules' }))
      api.mockResolvedValueOnce({ item: restored })
      fireEvent.click(screen.getByRole('button', { name: 'Add to shelf' }))
      expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
      expect(api).toHaveBeenLastCalledWith('shelf?id=back', { method: 'PATCH', body: { inUse: true, usage: 'auto' } })
      expect(onAdded).toHaveBeenCalledWith([restored, ...basics])
    })

    it('still asks when another of its kind is in use, and can be tried again', async () => {
      const { onAdded } = await choose([retired, ...basics, owned])
      expect(screen.getByText('Good Molecules · adding now')).toBeInTheDocument()
      api.mockRejectedValueOnce(new Error('offline'))
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      await screen.findByRole('alert')
      const swapped = { ...owned, inUse: false, retiredOn: '2026-12-09' }
      api.mockResolvedValueOnce({ shelf: [restored, ...basics, swapped] })
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
      expect(api).toHaveBeenLastCalledWith('me') // the first try had saved it all
      expect(onAdded).toHaveBeenCalledWith([restored, ...basics, swapped])
    })
  })
})

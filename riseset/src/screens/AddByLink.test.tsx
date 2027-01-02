import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { PlanContext, Product, ShelfRow } from '../lib/shelf'
import { AddProduct, LINK_DELAY_MS, TYPED_LINK_DELAY_MS } from './AddProduct'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const plan: PlanContext = { pregnant: false, today: new Date(2026, 11, 9), changesOn: '2026-12-09', pauseStarts: [] }
const row = (over: Partial<ShelfRow>): ShelfRow => ({ id: 'new', productId: null, brand: null, name: 'x', step: 'treat', activeClass: null, usage: 'auto', inUse: true, ...over })
const shelf = (['cleanse', 'moisturise', 'protect'] as const).map((step) => row({ id: step, name: step, step }))
const LINK = 'https://shop.com/p/night-serum'
const found = (over = {}) => ({ kind: 'found', name: 'Night Serum', brand: 'Acme', step: 'treat', actives: ['bha'], ingredientsRead: true, ...over })
const LIST = 'Water, Glycerin, Dimethicone, Phenoxyethanol, Xanthan Gum'

const type = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })
/** Lets the delay pass and the answer arrive. */
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(LINK_DELAY_MS) })
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

async function paste(answer: unknown, props: Partial<Parameters<typeof AddProduct>[0]> = {}) {
  const onAdded = vi.fn()
  const onClose = vi.fn()
  api.mockResolvedValueOnce(answer)
  render(<AddProduct shelf={shelf} plan={plan} onAdded={onAdded} onClose={onClose} {...props} />)
  type(LINK)
  await settle()
  return { onAdded, onClose }
}

describe('adding a product by link', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => { vi.useRealTimers(); api.mockReset() })

  it('reads the page, shows what it found and adds it', async () => {
    api.mockResolvedValueOnce(found())
    const onAdded = vi.fn()
    render(<AddProduct shelf={shelf} plan={plan} onAdded={onAdded} onClose={() => {}} />)
    expect(screen.getByText('Paste the link to a product page from a brand or shop.')).toBeInTheDocument()
    type('shop.com/p/night-serum')
    expect(screen.getByRole('status')).toHaveTextContent('Reading the page…')
    await settle()
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith('link', { method: 'POST', body: { url: 'shop.com/p/night-serum' } })
    expect(screen.getByRole('heading', { name: 'Check the details' })).toHaveFocus()
    expect(screen.getByText('Acme')).toBeInTheDocument()
    expect(screen.getByText('Treatment or serum')).toBeInTheDocument()
    expect(screen.getByText('BHA (salicylic acid)')).toBeInTheDocument()
    expect(onAdded).not.toHaveBeenCalled()

    api.mockResolvedValueOnce({ item: row({ name: 'Night Serum', activeClass: 'bha', startedOn: '2026-12-09' }) })
    click('Looks right, add it')
    await act(async () => {})
    expect(api).toHaveBeenLastCalledWith('shelf', { method: 'POST', body: { custom: { name: 'Night Serum', brand: 'Acme', step: 'treat', activeClass: 'bha' }, link: 'shop.com/p/night-serum' } })
    expect(screen.getByRole('heading', { name: 'Added to your shelf' })).toBeInTheDocument()
  })

  it('suggests a product for the library only after saying so', async () => {
    const notice = 'We may add this product to the Riseset library. We never share who added it.'
    await paste(found({ actives: [], ingredientsRead: false }))
    expect(screen.queryByText(notice)).toBeNull()
    fireEvent.change(screen.getByLabelText('Ingredients list'), { target: { value: LIST } })
    click('Check ingredients')
    expect(screen.getByText(notice)).toBeInTheDocument()
    click('Change details')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Better Name' } })
    api.mockResolvedValueOnce({ item: row({ name: 'Better Name' }) })
    click('Add to shelf')
    await act(async () => {})
    expect(api.mock.lastCall![1].body).toMatchObject({ custom: { name: 'Better Name' }, link: LINK, ingredients: LIST })
  })

  it('doesn’t suggest a product filled in without seeing the check screen', async () => {
    await paste(found({ actives: [], ingredientsRead: false }))
    click('Fill it in myself')
    api.mockResolvedValueOnce({ item: row({ name: 'Night Serum' }) })
    click('Add to shelf')
    await act(async () => {})
    expect(Object.keys(api.mock.lastCall![1].body)).toEqual(['custom'])
  })

  it('ignores a slow answer to an earlier link', async () => {
    let answer = (_: unknown) => {}
    api.mockReturnValueOnce(new Promise((r) => { answer = r }))
    render(<AddProduct shelf={shelf} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    type(LINK)
    await settle()
    api.mockResolvedValueOnce(found({ name: 'Second Serum' }))
    type('https://shop.com/p/second')
    await act(async () => answer(found({ name: 'First Serum' })))
    expect(screen.getByRole('status')).toBeInTheDocument()
    await settle()
    expect(screen.getByRole('heading', { name: 'Second Serum' })).toBeInTheDocument()
  })

  it('reads again after a failure when the text around the link changes', async () => {
    await paste('<html>')
    api.mockResolvedValueOnce({ kind: 'notProduct' })
    type(`Look ${LINK}`)
    expect(screen.queryByRole('alert')).toBeNull()
    await settle()
    expect(screen.getByRole('alert')).toHaveTextContent('That link doesn’t open a product page.')
  })

  it('names the other strong actives and saves the one that decides the plan', async () => {
    await paste(found({ actives: ['retinoid', 'bha', 'aha', 'vitamin_c'] }))
    expect(screen.getByText('Retinol or retinal')).toBeInTheDocument()
    expect(screen.getByText('It also has a BHA (salicylic acid), an AHA (glycolic or lactic acid) and vitamin C. Riseset plans it by the strong active above.')).toBeInTheDocument()
    api.mockResolvedValueOnce({ item: row({}) })
    click('Looks right, add it')
    await act(async () => {})
    expect(api.mock.lastCall![1].body.custom.activeClass).toBe('retinoid')
  })

  it('asks for the ingredients when a shop blocks us, and finds a retinol in them', async () => {
    await paste(found({ brand: null, actives: [], ingredientsRead: false }))
    expect(screen.getByRole('heading', { name: 'We couldn’t read the ingredients' })).toBeInTheDocument()
    expect(screen.queryByText('No strong actives found')).toBeNull()
    const box = screen.getByLabelText('Ingredients list')

    fireEvent.change(box, { target: { value: 'Niacinamide, zinc' } })
    click('Check ingredients')
    expect(screen.getByRole('alert')).toHaveTextContent('That doesn’t look like the whole list.')
    expect(box).toBeInvalid()

    fireEvent.change(box, { target: { value: `${LIST}, Retinol` } })
    expect(screen.queryByRole('alert')).toBeNull()
    click('Check ingredients')
    expect(screen.getByText('Retinol or retinal')).toBeInTheDocument()
    click('Back')
    expect(screen.getByLabelText('Ingredients list')).toHaveValue(`${LIST}, Retinol`)
  })

  it('keeps an active from part of a list when filling it in by hand', async () => {
    await paste(found({ actives: [], ingredientsRead: false }))
    fireEvent.change(screen.getByLabelText('Ingredients list'), { target: { value: 'Niacinamide, Retinol' } })
    click('Fill it in myself')
    expect(screen.getByRole('radio', { name: 'Retinol or retinal' })).toBeChecked()
  })

  it('waits for a link typed by hand to be finished', async () => {
    api.mockResolvedValue(found())
    render(<AddProduct shelf={shelf} plan={plan} onAdded={() => {}} onClose={() => {}} />)
    type('shop.com/p/ni')
    type('shop.com/p/nig')
    type('shop.com/q/nig')
    await settle()
    expect(api).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(TYPED_LINK_DELAY_MS) })
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('keeps a correction made after a save whose answer was lost', async () => {
    await paste(found({ actives: [] }))
    api.mockRejectedValueOnce(new Error('offline'))
    click('Looks right, add it')
    await act(async () => {})
    click('Change details')
    fireEvent.click(screen.getByRole('radio', { name: 'Moisturiser' }))
    api.mockResolvedValueOnce({ shelf: [...shelf, row({ id: 'lost', name: 'Night Serum', brand: 'Acme' })] })
    api.mockResolvedValueOnce({ item: row({ name: 'Night Serum', brand: 'Acme', step: 'moisturise' }) })
    click('Add to shelf')
    await act(async () => {})
    expect(api.mock.lastCall![1]).toMatchObject({ method: 'POST', body: { custom: { step: 'moisturise' } } })
  })

  it.each([['treat', null], ['treat', 'bha']] as const)('adds it once when a lost save is tried again after going back (%s, %s)', async (step, activeClass) => {
    const lost = row({ id: 'lost', name: 'Night Serum', brand: 'Acme', step, activeClass, startedOn: '2026-12-09' })
    const answer = found({ actives: activeClass ? [activeClass] : [] })
    api.mockResolvedValueOnce(answer)
    const Shelf = () => {
      const [rows, setRows] = useState(shelf)
      return <><AddProduct shelf={rows} plan={plan} onAdded={setRows} onClose={() => {}} /><output>{rows.length} products</output></>
    }
    render(<Shelf />)
    type(LINK)
    await settle()
    api.mockRejectedValueOnce(new Error('offline'))
    click('Looks right, add it')
    await act(async () => {})
    api.mockResolvedValue({ shelf: [...shelf, lost] })
    click('Back')
    await act(async () => {})
    expect(screen.getByText('4 products')).toBeInTheDocument()
    api.mockResolvedValueOnce(answer)
    type(LINK)
    await settle()
    click('Looks right, add it')
    await act(async () => {})
    expect(screen.queryByText(/You already have a/)).toBeNull()
    expect(api.mock.calls.filter(([path, init]) => path === 'shelf' && init.method === 'POST')).toHaveLength(1)
    expect(screen.getByText('4 products')).toBeInTheDocument()
  })

  it('tries the same link again after a failure, on Enter or another paste', async () => {
    await paste('<html>')
    api.mockResolvedValueOnce('<html>')
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    expect(screen.getByRole('status')).toBeInTheDocument()
    await settle()
    api.mockResolvedValueOnce(found())
    fireEvent.paste(screen.getByRole('searchbox'))
    await settle()
    expect(screen.getByRole('heading', { name: 'Check the details' })).toBeInTheDocument()
    expect(api).toHaveBeenCalledTimes(3)
  })

  it('keeps an active from the name when the pasted list doesn’t show it', async () => {
    await paste(found({ name: 'Retinol Serum', actives: ['retinoid'], ingredientsRead: false }))
    fireEvent.change(screen.getByLabelText('Ingredients list'), { target: { value: LIST } })
    click('Check ingredients')
    expect(screen.getByText('Retinol or retinal')).toBeInTheDocument()
  })

  it.each([['treat', true], ['protect', false]] as const)('only gives the vitamin C hint for a serum (%s)', async (step, shown) => {
    await paste(found({ step, actives: ['vitamin_c'] }))
    expect(screen.queryByText('Antioxidant. Best in the morning, under sunscreen.') !== null).toBe(shown)
  })

  it('says when a whole list has no strong actives', async () => {
    await paste(found({ actives: [] }))
    expect(screen.getByText('No strong actives found')).toBeInTheDocument()
    expect(screen.getByText('We checked the ingredients list')).toBeInTheDocument()
  })

  it('fills in the form for changes, and goes back to what it found', async () => {
    await paste(found())
    click('Change details')
    expect(screen.getByLabelText('Name')).toHaveValue('Night Serum')
    expect(screen.getByLabelText('Brand (optional)')).toHaveValue('Acme')
    expect(screen.getByRole('radio', { name: 'Treatment or serum' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'BHA (salicylic acid)' })).toBeChecked()
    click('Back')
    expect(screen.getByRole('heading', { name: 'Check the details' })).toBeInTheDocument()
  })

  it('asks for the name when neither the page nor the link gives one', async () => {
    await paste(found({ name: '', brand: null }))
    expect(screen.getByRole('heading', { name: 'Add by name' })).toHaveFocus()
    expect(screen.getByLabelText('Name')).toHaveValue('')
    expect(screen.getByRole('radio', { name: 'Treatment or serum' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'BHA (salicylic acid)' })).toBeChecked()
  })

  it('says when the link isn’t a product page, until the link changes', async () => {
    await paste({ kind: 'notProduct' })
    expect(screen.getByRole('alert')).toHaveTextContent('That link doesn’t open a product page.')
    expect(screen.getByRole('searchbox')).toBeInvalid()
    type('retinol')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('searchbox')).toBeValid()
  })

  it('shows a failure and still offers adding by name', async () => {
    await paste('<html>')
    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t read that link.')
    expect(screen.queryByText('Reading the page…')).toBeNull()
    expect(screen.getByRole('button', { name: /Can’t find it\?/ })).toBeInTheDocument()
  })

  it('opens a product the library already has, unless it’s on the shelf', async () => {
    const product: Product = { id: 'p1', brand: 'Acme', name: 'Night Serum', step: 'treat', activeClass: null, keyIngredients: [], defaultUsage: 'auto' }
    await paste({ kind: 'inLibrary', product })
    expect(screen.getByRole('heading', { name: 'Night Serum' })).toHaveFocus()
    expect(screen.getByRole('radiogroup', { name: 'When should you use it?' })).toBeInTheDocument()
  })

  it('doesn’t add a library product twice', async () => {
    const product: Product = { id: 'p1', brand: 'Acme', name: 'Night Serum', step: 'treat', activeClass: null, keyIngredients: [], defaultUsage: 'auto' }
    await paste({ kind: 'inLibrary', product }, { shelf: [...shelf, row({ productId: 'p1' })] })
    expect(screen.getByText('On your shelf')).toBeInTheDocument()
  })

  it('asks how to use a second product of the same kind', async () => {
    await paste(found(), { shelf: [...shelf, row({ id: 'old', name: 'Old BHA', activeClass: 'bha' })] })
    click('Looks right, add it')
    expect(screen.getByRole('heading', { name: /You already have a/ })).toBeInTheDocument()
    expect(api).toHaveBeenCalledTimes(1)
  })

  it('never puts a retinoid in a pregnant person’s week', async () => {
    const { onClose } = await paste(found({ actives: ['retinoid'] }), { plan: { ...plan, pregnant: true } })
    api.mockResolvedValueOnce({ item: row({ name: 'Night Serum', activeClass: 'retinoid', startedOn: '2026-12-09' }) })
    click('Looks right, add it')
    await act(async () => {})
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByText('Your active nights')).toBeNull()
  })
})

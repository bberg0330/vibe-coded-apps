import { changeProduct } from './saveShelf'
import type { ShelfRow } from './shelf'

const api = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ api }))

const row = (over: Partial<ShelfRow> & Pick<ShelfRow, 'id'>): ShelfRow =>
  ({ productId: null, brand: null, name: over.id, step: 'treat', activeClass: 'retinoid', usage: 'auto', inUse: true, ...over })
const on = '2026-12-09'

describe('changeProduct', () => {
  afterEach(() => api.mockReset())
  const old = row({ id: 'old' })
  const back = row({ id: 'new', inUse: false })
  const saved = row({ id: 'new', startedOn: on })
  const body = (id: string, b: unknown) => [`shelf?id=${id}`, { method: 'PATCH', body: b }]

  it('swaps in one request and returns the new shelf', async () => {
    api.mockResolvedValueOnce({ item: saved })
    expect(await changeProduct([old, back], 'new', { inUse: true, retire: ['old'] }, on)).toEqual([{ ...old, inUse: false, retiredOn: on }, saved])
    expect(api.mock.calls).toEqual([body('new', { inUse: true, retire: ['old'] })])
  })

  it('sends nothing when an earlier try saved it all', async () => {
    const now = [{ ...old, inUse: false }, saved]
    expect(await changeProduct(now, 'new', { inUse: true, usage: 'auto', retire: ['old'] }, on, ['old'])).toBe(now)
    expect(api).not.toHaveBeenCalled()
  })

  it('brings back what an earlier try retired when the choice has changed', async () => {
    const off = { ...saved, usage: 'not_scheduled' as const }
    api.mockResolvedValueOnce({ item: old }).mockResolvedValueOnce({ item: off })
    expect(await changeProduct([{ ...old, inUse: false }, saved], 'new', { inUse: true, usage: 'not_scheduled' }, on, ['old'])).toEqual([old, off])
    expect(api.mock.calls).toEqual([body('old', { inUse: true }), body('new', { inUse: true, usage: 'not_scheduled' })])
  })

  it('fails on an answer without a product', async () => {
    api.mockResolvedValueOnce({})
    await expect(changeProduct([old], 'old', { inUse: false }, on)).rejects.toThrow('We couldn’t save that')
  })
})

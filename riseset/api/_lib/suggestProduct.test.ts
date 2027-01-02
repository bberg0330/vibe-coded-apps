import { fakeStore } from './fakeStore'
import { addToShelf } from './handlers'

const ME = 'user-1'
const NOW = new Date('2026-12-09T12:00:00Z')
const custom = { name: 'Night Serum', brand: 'Acme', step: 'treat', activeClass: 'bha' }
const LINK = 'https://shop.com/p/night-serum'

describe('suggesting a product added by link', () => {
  const setUp = () => {
    const fake = fakeStore([{ id: 'p1', brand: 'Acme', name: 'Cream', step: 'moisturise', activeClass: null, keyIngredients: [], defaultUsage: 'auto' }])
    return { ...fake, add: (body: unknown, user = ME) => addToShelf(fake.store, user, body, NOW) }
  }

  it('saves the details without who added it or what follows "?" in the link', async () => {
    const { add, suggestions } = setUp()
    expect((await add({ custom, link: 'shop.com/p/night-serum?email=a@b.com#top', ingredients: ' Water, Salicylic Acid ' })).status).toBe(201)
    expect(suggestions).toEqual([{ link: LINK, name: 'Night Serum', brand: 'Acme', step: 'treat', activeClass: 'bha', ingredients: 'Water, Salicylic Acid' }])
    expect(JSON.stringify(suggestions)).not.toContain(ME)
  })

  it('makes one suggestion for a product, keeping the first', async () => {
    const { add, suggestions } = setUp()
    await add({ custom, link: LINK })
    await add({ custom: { ...custom, step: 'other' }, link: `${LINK}?ref=app` }, 'user-2')
    expect(suggestions).toHaveLength(1)
    expect(suggestions[0]).toMatchObject({ step: 'treat', ingredients: null })
  })

  it('keeps products apart when a shop names them only after "?"', async () => {
    const { add, suggestions } = setUp()
    await add({ custom, link: 'https://shop.com/product?id=1' })
    await add({ custom: { ...custom, name: 'Day Cream' }, link: 'https://shop.com/product?id=2' })
    expect(suggestions.map((s) => s.name)).toEqual(['Night Serum', 'Day Cream'])
  })

  it('makes none for a product added by name, from the library, or with a bad link', async () => {
    const { add, suggestions } = setUp()
    for (const body of [{ custom }, { productId: 'p1', link: LINK }, { custom, link: 'not a link' }, { custom, link: 7 }, { custom, link: 'https://user:pass@shop.com/p' }])
      expect((await add(body)).status).toBe(201)
    expect(suggestions).toEqual([])
  })

  it('makes none when the product isn’t added', async () => {
    const { add, suggestions } = setUp()
    expect((await add({ custom: { ...custom, step: 'polish' }, link: LINK })).status).toBe(400)
    expect(suggestions).toEqual([])
  })

  it('still adds the product when the suggestion can’t be saved, and logs why', async () => {
    const { add, store } = setUp()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    store.addSuggestion = async () => { throw new Error('database down') }
    const res = await add({ custom, link: LINK })
    expect(res).toMatchObject({ status: 201, body: { item: { name: 'Night Serum' } } })
    expect(log).toHaveBeenCalledWith(expect.stringContaining('suggestion'), 'database down')
    expect(await store.listShelf(ME)).toHaveLength(1)
    log.mockRestore()
  })
})

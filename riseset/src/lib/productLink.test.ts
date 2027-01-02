import { isLinkResult, linkIn } from './productLink'

describe('finding a link in the search box', () => {
  it.each([
    ['https://shop.com/p/serum', 'https://shop.com/p/serum'],
    [' shop.com/p/serum ', 'shop.com/p/serum'],
    ['CeraVe Cream https://a.co/d/abc', 'https://a.co/d/abc'],
    ['(https://shop.com/p/serum).', 'https://shop.com/p/serum'],
    ['https://shop.com/p/serum_(30ml)', 'https://shop.com/p/serum_(30ml)'],
    ['(see https://shop.com/p/serum_(30ml)).', 'https://shop.com/p/serum_(30ml)'],
    ['**https://shop.com/p/serum**', 'https://shop.com/p/serum'],
    ['https://shop.com/p/serum…', 'https://shop.com/p/serum'],
    ['https://sh', null],
    ['st.ives', null],
    ['retinol 0.3%', null],
    ['AHA/BHA toner', null],
    ['', null],
  ])('%s', (text, link) => expect(linkIn(text)).toBe(link))
})

describe('checking the server’s answer', () => {
  const found = { kind: 'found', name: '', brand: null, step: 'treat', actives: ['bha'], ingredientsRead: false }
  const product = { id: 'p1', brand: 'Acme', name: 'Serum', step: 'treat', activeClass: null, keyIngredients: [], defaultUsage: 'auto' }

  it('accepts each kind', () => {
    for (const ok of [{ kind: 'notProduct' }, found, { kind: 'inLibrary', product }]) expect(isLinkResult(ok)).toBe(true)
  })

  it('refuses anything the screens couldn’t show', () => {
    const bad = [
      null, undefined, {}, 'x', { kind: 'found' }, { kind: 'inLibrary' },
      { ...found, step: 'polish' }, { ...found, actives: ['zinc'] }, { ...found, brand: {} }, { ...found, ingredientsRead: undefined },
      { kind: 'inLibrary', product: { ...product, keyIngredients: undefined } },
      { kind: 'inLibrary', product: { ...product, defaultUsage: 'sometimes' } },
    ]
    for (const b of bad) expect(isLinkResult(b)).toBe(false)
  })
})

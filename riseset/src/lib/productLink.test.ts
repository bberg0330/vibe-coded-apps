import { isLinkResult, linkIn } from './productLink'

describe('finding a link in the search box', () => {
  it.each([
    ['https://shop.com/p/serum', 'https://shop.com/p/serum'],
    [' shop.com/p/serum ', 'shop.com/p/serum'],
    ['CeraVe Cream https://a.co/d/abc', 'https://a.co/d/abc'],
    ['st.ives', null],
    ['retinol 0.3%', null],
    ['AHA/BHA toner', null],
    ['', null],
  ])('%s', (text, link) => expect(linkIn(text)).toBe(link))
})

it('only trusts answers with the shape the screens need', () => {
  expect(isLinkResult({ kind: 'notProduct' })).toBe(true)
  expect(isLinkResult({ kind: 'found', name: '', brand: null, step: 'treat', actives: [], ingredientsRead: false })).toBe(true)
  for (const bad of [null, undefined, {}, 'x', { kind: 'found' }, { kind: 'inLibrary' }]) expect(isLinkResult(bad)).toBe(false)
})

// @vitest-environment node
import { fakeStore } from './fakeStore'
import type { Fetched } from './fetchPage'
import { readLink } from './productLink'
import type { Product } from './store'

const cream: Product = { id: 'p-cream', brand: 'Paula’s Choice', name: 'Night Cream', step: 'moisturise', activeClass: null, keyIngredients: [], defaultUsage: 'auto' }
const { store } = fakeStore([cream])

const read = async (link: string, page: Fetched | string) =>
  (await readLink(store, { url: link }, async (url) => (typeof page === 'string' ? { kind: 'page', html: page, url } : page))).body
const shopPage = (name: string, brand: string, ingredients = '') =>
  `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name, brand })}</script>${ingredients && `<h3>Ingredients</h3><p>${ingredients}</p>`}`

describe('reading a pasted link', () => {
  it('suggests the step and strong actives', async () => {
    expect(await read('shop.com/p/x', shopPage('Renewing Serum', 'Acme', 'Water, Glycerin, Glycolic Acid, Retinol, Phenoxyethanol'))).toEqual({
      kind: 'found', name: 'Renewing Serum', brand: 'Acme', step: 'treat', actives: ['retinoid', 'aha'], ingredientsRead: true,
    })
  })

  it('opens the library’s own entry when it has the product', async () => {
    expect(await read('shop.com/p/x', shopPage("Paula's Choice Night Cream", "Paula's Choice"))).toEqual({ kind: 'inLibrary', product: cream })
  })

  it('doesn’t match another brand’s product of the same name', async () => {
    expect(await read('shop.com/p/x', shopPage('Night Cream', 'Acme'))).toMatchObject({ kind: 'found', brand: 'Acme' })
  })

  it('falls back to the link when a shop blocks us, and says the ingredients weren’t read', async () => {
    expect(await read('https://shop.com/product/retinol-serum-P427417', { kind: 'blocked' })).toEqual({
      kind: 'found', name: 'Retinol Serum', brand: null, step: 'treat', actives: ['retinoid'], ingredientsRead: false,
    })
  })

  it('treats a product path with an unreadable page the same way', async () => {
    expect(await read('https://shop.com/products/night-balm', '<div id="app"></div>')).toMatchObject({ kind: 'found', name: 'Night Balm', ingredientsRead: false })
  })

  it('keeps an active named in a list that was cut short, without calling the list read', async () => {
    expect(await read('shop.com/p/x', shopPage('Night Serum', 'Acme', 'Water, Glycerin, Dimethicone, Phenoxyethanol, Retinol,'))).toMatchObject({ actives: ['retinoid'], ingredientsRead: false })
    expect(await read('shop.com/p/x', shopPage('Night Serum', 'Acme', 'Free from retinol, parabens,'))).toMatchObject({ actives: [], ingredientsRead: false })
  })

  it('takes the name from where a short link leads', async () => {
    const url = new URL('https://shop.com/Night-Balm/dp/B07XYZ1234')
    expect(await read('https://s.co/d/abc', { kind: 'page', html: '', url })).toMatchObject({ kind: 'found', name: 'Night Balm' })
  })

  it('says when the link isn’t a product', async () => {
    expect(await read('https://shop.com/about', '<h1>About us</h1>')).toEqual({ kind: 'notProduct' })
    expect(await read('https://shop.com/p/gone', { kind: 'missing' })).toEqual({ kind: 'notProduct' })
  })

  it('never opens something that isn’t a public web page', async () => {
    const open = vi.fn()
    expect((await readLink(store, { url: 'https://127.0.0.1/p/x' }, open)).body).toEqual({ kind: 'notProduct' })
    expect((await readLink(store, {}, open)).status).toBe(400)
    expect(open).not.toHaveBeenCalled()
  })
})

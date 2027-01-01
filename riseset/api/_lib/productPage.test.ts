// @vitest-environment node
import { isProductPath, nameFromLink, readProductPage } from './productPage'

const INCI = 'Water, Glycerin, Cetearyl Alcohol, Dimethicone, Phenoxyethanol, Xanthan Gum'
const ld = (data: unknown) => `<script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script>`
const product = (extra = {}) => ({ '@type': 'Product', name: 'Night Serum', brand: { '@type': 'Brand', name: 'Acme' }, ...extra })

describe('reading a product page', () => {
  it('takes the name and brand from structured data, and the list under its heading', () => {
    expect(readProductPage(`${ld(product({ name: 'Acme Night &amp; Day Serum®' }))}<h3>Ingredients</h3><p>Water, <a href="/g">Glycerin</a>, Cetearyl&nbsp;Alcohol, Dimethicone, Phenoxyethanol</p>`)).toEqual({
      name: 'Night & Day Serum',
      brand: 'Acme',
      ingredients: 'Ingredients\nWater, Glycerin, Cetearyl Alcohol, Dimethicone, Phenoxyethanol',
    })
  })

  it('ignores ingredients named anywhere else on the page', () => {
    const page = readProductPage(`${ld(product())}<nav><a>Salicylic acid</a><a>Retinol</a></nav><h3>Ingredients</h3><p>${INCI}</p><p>Pairs well with retinol, our cleanser, water, toner, oil and more.</p>`)
    expect(page?.ingredients).toBe(`Ingredients\n${INCI}`)
  })

  it('finds a list labelled only in the markup', () => {
    expect(readProductPage(`${ld(product())}<div class="keyIngredients-details"><p>${INCI}</p></div>`)?.ingredients).toContain(INCI)
  })

  it('reads a list kept in the structured data', () => {
    const data = product({ additionalProperty: [{ name: 'Key Ingredients', value: 'Retinol' }, { name: 'Product Ingredients', value: INCI.split(', ') }] })
    expect(readProductPage(ld(data))?.ingredients).toBe(INCI.replace(/, /g, ','))
  })

  it('keeps a US drug label’s active ingredient with the rest', () => {
    const page = readProductPage(`${ld(product())}<h3>Active ingredient</h3><p>Salicylic acid 2%</p><p>Uses</p><h3>Inactive ingredients</h3><p>${INCI}</p>`)
    expect(page?.ingredients).toMatch(/^Active ingredient\nSalicylic acid 2%[^]*Inactive ingredients\nWater/)
  })

  it('says when a product page has no list', () => {
    expect(readProductPage(ld(product()))).toEqual({ name: 'Night Serum', brand: 'Acme', ingredients: null })
  })

  it('copes with broken structured data', () => {
    expect(readProductPage(`${ld('{"@type": "Product", ')}${ld('{"@type":"Product","name":"Night\nSerum"}')}`)?.name).toBe('Night Serum')
    expect(readProductPage(ld({ '@type': 'Product', name: 7, brand: [], additionalProperty: 'x' }))).toEqual({ name: '', brand: null, ingredients: null })
  })

  it('uses the page’s title when there is no structured data', () => {
    const body = `<h3>Ingredients</h3><p>${INCI}</p>`
    expect(readProductPage(`<meta property="og:title" content="Night Serum | Acme">${body}`)?.name).toBe('Night Serum')
    expect(readProductPage(`<h1>Cart</h1><span id="productTitle"> Night Serum </span><input id="productTitle">${body}`)?.name).toBe('Night Serum')
  })

  it.each(['<script>', '<script', '<!--', '<a ', '<', '<div class="ingredients', '&#', 'a,', '<p>active ingredient\n', '<x id="productTitle">'])(
    'isn’t slowed down by a page built from %s',
    (part) => {
      const before = performance.now()
      readProductPage(part.repeat(1_000_000 / part.length))
      expect(performance.now() - before).toBeLessThan(2000)
    },
  )

  it('isn’t fooled by pages that only list products', () => {
    expect(readProductPage(ld({ '@type': 'ItemList', itemListElement: [product()] }))).toBeNull()
    expect(readProductPage('<h1>About us</h1>')).toBeNull()
  })
})

describe('reading the link itself', () => {
  it.each([
    ['https://shop.com/product/niacinamide-10-zinc-1-P427417', 'Niacinamide 10 Zinc 1'],
    ['https://shop.com/CeraVe-Moisturizing-Cream/dp/B00TTD9BRC?th=1', 'CeraVe Moisturizing Cream'],
    ['https://shop.com/skin/night-serum.html', 'Night Serum'],
    ['https://shop.com/p/%E0%A4%A', ''],
    ['https://shop.com/', ''],
  ])('%s', (link, name) => expect(nameFromLink(new URL(link))).toBe(name))

  it('knows a product path', () => {
    expect(isProductPath(new URL('https://shop.com/products/night-serum'))).toBe(true)
    expect(isProductPath(new URL('https://shop.com/about'))).toBe(false)
  })
})

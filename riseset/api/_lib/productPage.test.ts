// @vitest-environment node
import { nameFromLink, readProductPage as readAt } from './productPage'

const readProductPage = (html: string, path = '/p/night-serum') => readAt(html, new URL(path, 'https://shop.com'))
const INCI = 'Water, Glycerin, Cetearyl Alcohol, Dimethicone, Phenoxyethanol, Xanthan Gum'
const ld = (data: unknown) => `<script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script>`
const product = (extra = {}) => ({ '@type': 'Product', name: 'Night Serum', brand: { '@type': 'Brand', name: 'Acme' }, ...extra })

describe('reading a product page', () => {
  it('takes the name and brand from structured data, and the list under its heading', () => {
    expect(readProductPage(`${ld(product({ name: 'Acme Night &amp; Day Serum®' }))}<h3>Ingredients</h3><p>Water, <a href="/g">Glycerin</a>, Cetearyl&nbsp;Alcohol, Dimethicone, Phenoxyethanol</p>`)).toEqual({
      name: 'Night & Day Serum',
      brand: 'Acme',
      ingredients: 'Water, Glycerin, Cetearyl Alcohol, Dimethicone, Phenoxyethanol',
    })
  })

  it('ignores ingredients named anywhere else on the page', () => {
    const page = readProductPage(`${ld(product())}<nav><a>Salicylic acid</a><a>Retinol</a></nav><h3>Ingredients</h3><p>${INCI}</p>`)
    expect(page?.ingredients).toBe(INCI)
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
    expect(page?.ingredients).toMatch(/^Active ingredient\nSalicylic acid 2%[^]*Water/)
  })

  it.each([
    ['continues after a line break', `<p>${INCI},<br>Retinol, Carbomer</p>`, /Retinol/],
    ['has one ingredient to a line', `<ul>${`${INCI}, Retinol`.split(', ').map((i) => `<li>${i}</li>`).join('')}</ul>`, /Retinol/],
  ])('reads a list that %s', (_, list, expected) => {
    expect(readProductPage(`${ld(product())}<h3>Ingredients</h3>${list}`)?.ingredients).toMatch(expected)
  })

  it.each([
    ['there are two different lists', `<h3>Ingredients</h3><p>${INCI}, Retinol</p><h2>You may also like</h2><h3>Ingredients</h3><p>${INCI}, Squalane, Panthenol, Carbomer</p>`],
    ['another list sits beside one written line by line', `<h3>Ingredients</h3>${`${INCI}, Retinol`.split(', ').map((i) => `<li>${i}</li>`).join('')}<h3>Ingredients</h3><p>${INCI}</p>`],
    ['an active is named right after it', `<h3>Ingredients</h3><p>${INCI}</p><p>Active: Retinol 0.3%</p>`],
    ['only the inactive half is there', `<a>Active ingredients guide</a>${'<p>Menu</p>'.repeat(80)}<h3>Inactive ingredients</h3><p>${INCI}</p>`],
    ['only key ingredients are listed', `<h3>Key ingredients</h3><p>${INCI}</p>`],
  ])('gives no list when %s', (_, body) => {
    expect(readProductPage(ld(product()) + body)).toMatchObject({ name: 'Night Serum', ingredients: null })
  })

  it('reads every active on a Canadian drug label', () => {
    const page = readProductPage(`${ld(product())}<p>Medicinal ingredients</p><p>Zinc oxide 10%</p><p>Sunscreen</p><p>Purpose</p><p>Adapalene 0.1%</p><h3>Non-medicinal ingredients</h3><p>${INCI}</p>`)
    expect(page?.ingredients).toContain('Adapalene')
  })

  it('takes a product type written as a web address', () => {
    expect(readProductPage(ld(product({ '@type': 'http://schema.org/Product' })), '/x')?.name).toBe('Night Serum')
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
    expect(readProductPage(ld({ '@type': 'ItemList', itemListElement: [product()] }), '/serums')).toBeNull()
    expect(readProductPage('<h1>About us</h1>', '/about')).toBeNull()
    expect(readProductPage(`<h2>Ingredients</h2><p>${INCI}</p>`, '/soap-recipe')).toBeNull()
  })
})

describe('reading the link itself', () => {
  it.each([
    ['https://shop.com/product/niacinamide-10-zinc-1-P427417', 'Niacinamide 10 Zinc 1'],
    ['https://shop.com/CeraVe-Moisturizing-Cream/dp/B00TTD9BRC?th=1', 'CeraVe Moisturizing Cream'],
    ['https://shop.com/skin/night-serum.html', 'Night Serum'],
    ['https://shop.com/collections/face-creams-and-serums/products/retinol', 'Retinol'],
    ['https://shop.com/dp/B07XYZ1234', ''],
    ['https://shop.com/p/%E0%A4%A', ''],
    ['https://shop.com/', ''],
  ])('%s', (link, name) => expect(nameFromLink(new URL(link))).toBe(name))
})

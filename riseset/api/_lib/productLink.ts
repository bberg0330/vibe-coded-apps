import { activesInName, activesNamed, activesOnList, guessStep, isSelection, mergeActives } from '../../src/lib/ingredients.js'
import type { LinkResult } from '../../src/lib/productLink.js'
import { fetchPage, pageUrl, type Fetched } from './fetchPage.js'
import type { Result } from './handlers.js'
import { nameFromLink, readProductPage } from './productPage.js'
import type { Product, RisesetStore } from './store.js'

const matchKey = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z\d]/g, '')

/** The library's own entry with exactly this brand and name, whatever the punctuation. */
async function inLibrary(store: RisesetStore, name: string, brand: string | null): Promise<Product | undefined> {
  // Searching by one plain word of the brand keeps "Paula's" and "Paula’s" together.
  const word = (brand ?? '').split(/[^a-z\d]+/i).sort((a, b) => b.length - a.length)[0]
  if (!brand || !name || !word) return undefined
  const matches = await store.searchProducts(word, 200)
  return matches.find((p) => matchKey(p.name) === matchKey(name) && matchKey(p.brand) === matchKey(brand))
}

/** `POST /api/link`: reads a shop's product page and suggests the details to check. */
export async function readLink(store: RisesetStore, input: unknown, open: (url: URL) => Promise<Fetched> = fetchPage): Promise<Result> {
  const link = typeof input === 'object' && input !== null ? (input as { url?: unknown }).url : undefined
  if (typeof link !== 'string') return { status: 400, body: { error: 'Send the link to a product page.' } }
  const answer = (body: LinkResult): Result => ({ status: 200, body })

  const url = pageUrl(link)
  if (!url) return answer({ kind: 'notProduct' })
  const fetched = await open(url)
  if (fetched.kind === 'missing') return answer({ kind: 'notProduct' })

  const page = fetched.kind === 'page' ? readProductPage(fetched.html, fetched.url) : null
  if (fetched.kind === 'page' ? !page : url.pathname === '/') return answer({ kind: 'notProduct' })

  const name = page?.name || nameFromLink(fetched.kind === 'page' ? fetched.url : url)
  const brand = page?.brand ?? null
  const product = await inLibrary(store, name, brand)
  if (product) return answer({ kind: 'inLibrary', product })

  const text = page?.ingredients ?? ''
  const listed = activesOnList(text)
  // Part of a list can't show there are no actives, but one it names still counts.
  const named = isSelection(text) ? [] : activesNamed(text)
  return answer({
    kind: 'found',
    name,
    brand,
    step: guessStep(name),
    actives: mergeActives(listed ?? named, activesInName(name)),
    ingredientsRead: listed !== null,
  })
}

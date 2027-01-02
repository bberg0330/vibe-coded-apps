import { MAX_LIST } from '../../src/lib/ingredients.js'
import { pageUrl } from './fetchPage.js'
import type { CustomProduct, RisesetStore } from './store.js'

/** The link without what follows "?", which can carry tracking or account details. */
function plainLink(link: unknown): string | null {
  const url = typeof link === 'string' ? pageUrl(link) : null
  if (!url) return null
  url.search = ''
  return url.href
}

/**
 * Keeps a product added by link for the owner to review for the library, once
 * per link and name (some shops name the product only after the "?") and
 * without who added it. It's already on the person's shelf, so a
 * bad link or a failure here never stops the add.
 */
export async function suggestProduct(store: RisesetStore, input: { link?: unknown; ingredients?: unknown }, product: CustomProduct): Promise<void> {
  const link = plainLink(input.link)
  if (!link) return
  const ingredients = typeof input.ingredients === 'string' ? input.ingredients.trim().slice(0, MAX_LIST) : ''
  try {
    await store.addSuggestion({ link, name: product.name, brand: product.brand ?? null, step: product.step, activeClass: product.activeClass, ingredients: ingredients || null })
  } catch (error) {
    console.error('riseset suggestion: not saved', error instanceof Error ? error.message : error)
  }
}

import type { ActiveClass, Step } from '../engine/week.js'
import type { Product } from './shelf.js'

/** A product read from its page, for the person to check before it's added. */
export type FoundProduct = {
  /** Empty when neither the page nor the link gives one. */
  name: string
  brand: string | null
  step: Step
  /** Strong actives, the one that decides the plan first. */
  actives: ActiveClass[]
  /** False when only the name was checked, so "no actives" can't be claimed. */
  ingredientsRead: boolean
}

/** What a pasted link turned out to be. Nothing is saved yet. */
export type LinkResult = { kind: 'inLibrary'; product: Product } | ({ kind: 'found' } & FoundProduct) | { kind: 'notProduct' }

/** Whether an answer from `POST /api/link` has the shape the screens need. */
export function isLinkResult(data: unknown): data is LinkResult {
  const r = data as Partial<Record<string, unknown>> | null | undefined
  if (r?.kind === 'notProduct') return true
  if (r?.kind === 'inLibrary') return typeof (r.product as Product | undefined)?.id === 'string'
  return r?.kind === 'found' && typeof r.name === 'string' && typeof r.step === 'string' && Array.isArray(r.actives)
}

/**
 * The link in what someone typed or pasted, if there is one. Shop apps share
 * "Look at this https://…", and browsers may copy "shop.com/…" without https.
 * A bare "st.ives" is a search.
 */
export const linkIn = (text: string): string | null =>
  text.match(/https?:\/\/\S+/i)?.[0] ?? text.match(/^\s*((?:[a-z\d-]+\.)+[a-z]{2,}\/\S*)\s*$/i)?.[1] ?? null

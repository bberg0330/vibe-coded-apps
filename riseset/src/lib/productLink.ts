import { ACTIVES, STEPS, USAGES, type ActiveClass, type Step } from '../engine/week.js'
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

const isText = (v: unknown) => typeof v === 'string'
const isStep = (v: unknown) => STEPS.some((s) => s === v)
const isActive = (v: unknown) => ACTIVES.some((a) => a === v)
const isList = (v: unknown, each: (x: unknown) => boolean) => Array.isArray(v) && v.every(each)

const isFound = (r: Record<string, unknown>) =>
  isText(r.name) && (r.brand === null || isText(r.brand)) && isStep(r.step) && isList(r.actives, isActive) && typeof r.ingredientsRead === 'boolean'

const isProduct = (p: Record<string, unknown>) =>
  isText(p.id) && isText(p.name) && isText(p.brand) && isStep(p.step) && (p.activeClass === null || isActive(p.activeClass))
  && isList(p.keyIngredients, isText) && USAGES.some((u) => u === p.defaultUsage)

/** Whether an answer from `POST /api/link` has everything the screens read. */
export function isLinkResult(data: unknown): data is LinkResult {
  const r = (data ?? {}) as Record<string, unknown>
  if (r.kind === 'found') return isFound(r)
  if (r.kind === 'inLibrary') return isProduct((r.product ?? {}) as Record<string, unknown>)
  return r.kind === 'notProduct'
}

const FULL_LINK = /https?:\/\/[^\s/]+\.\S+/i
const BARE_LINK = /^(?:[a-z\d-]+\.)+[a-z]{2,}\/\S*$/i
const END_PUNCTUATION = /[).,;:!?'"”’\]>]+$/

/**
 * The link in what someone typed or pasted, if there is one. Shop apps share
 * "Look at this https://…", and browsers may copy "shop.com/…" without https.
 * A bare "st.ives" is a search. Punctuation from the sentence around it isn't
 * part of the link.
 */
export function linkIn(text: string): string | null {
  const link = text.match(FULL_LINK) ?? text.trim().match(BARE_LINK)
  return link && link[0].replace(END_PUNCTUATION, '')
}

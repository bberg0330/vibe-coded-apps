import { MORNING_ACTIVES, NIGHT_ACTIVES, type ActiveClass, type Step } from '../engine/week.js'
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

const STEPS: Step[] = ['cleanse', 'treat', 'moisturise', 'protect', 'other']
const isStep = (v: unknown) => STEPS.includes(v as Step)
const isActive = (v: unknown) => [...NIGHT_ACTIVES, ...MORNING_ACTIVES].includes(v as ActiveClass)
const isText = (v: unknown) => typeof v === 'string'

/** Whether an answer from `POST /api/link` has everything the screens read. */
export function isLinkResult(data: unknown): data is LinkResult {
  const r = (data ?? {}) as Record<string, unknown>
  switch (r.kind) {
    case 'notProduct':
      return true
    case 'found':
      return isText(r.name) && (r.brand === null || isText(r.brand)) && isStep(r.step) && Array.isArray(r.actives) && r.actives.every(isActive) && typeof r.ingredientsRead === 'boolean'
    case 'inLibrary': {
      const p = (r.product ?? {}) as Record<string, unknown>
      return [p.id, p.name, p.brand, p.defaultUsage].every(isText) && isStep(p.step) && (p.activeClass === null || isActive(p.activeClass)) && Array.isArray(p.keyIngredients) && p.keyIngredients.every(isText)
    }
    default:
      return false
  }
}

/**
 * The link in what someone typed or pasted, if there is one. Shop apps share
 * "Look at this https://…", and browsers may copy "shop.com/…" without https.
 * A bare "st.ives" is a search.
 */
export function linkIn(text: string): string | null {
  const link = text.match(/https?:\/\/[^\s/]+\.\S+/i)?.[0] ?? text.match(/^\s*((?:[a-z\d-]+\.)+[a-z]{2,}\/\S*)\s*$/i)?.[1]
  return link ? withoutSentence(link) : null
}

/** Drops punctuation that belongs to the sentence around a link, but keeps a bracket the link itself opened. */
function withoutSentence(link: string): string {
  const closesItsOwn = link.endsWith(')') && link.split('(').length >= link.split(')').length
  return closesItsOwn || !/[).,;:!?'"”’\]>…*]$/.test(link) ? link : withoutSentence(link.slice(0, -1))
}

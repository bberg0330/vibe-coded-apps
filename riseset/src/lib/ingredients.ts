import { MORNING_ACTIVES, NIGHT_ACTIVES, type ActiveClass, type Step } from '../engine/week.js'

/**
 * How each strong active is written on an ingredients list. Shops glue words
 * together ("GlycerinRetinol"), so these mostly don't ask for a word start:
 * naming an active that isn't there is a quick fix for the person, while
 * missing one breaks the plan's safety rules.
 */
const ON_LIST: Record<ActiveClass, RegExp> = {
  retinoid: /retr?in(ol|al|yl|oi|oate|oxy)|tretinoin|adapalene|tazarotene|trifarotene|vitamin a\b/i,
  bha: /(?<!acetyl)salicyli(c acid|que)|betaine salicylate/i,
  aha: /glycoli(c acid|que)|(?<!poly\s?)lacti(c acid|que)|mandeli(c acid|que)|ammonium lactate|(ammonium|sodium) glycolate/i,
  vitamin_c: /(?<!iso)ascorbi(c acid|que)|ascorbyl (?!palmitate|stearate)|ascorbate\b/i,
  benzoyl_peroxide: /benzoyl\s?peroxide/i,
}

/** Short forms that only product names use. */
const IN_NAME: Partial<Record<ActiveClass, RegExp>> = {
  retinoid: /\bretin-a\b|differin|granactive/i,
  bha: /\bBHA\b/i,
  aha: /\bAHAs?\b|glycolic|lactic|mandelic/i,
  vitamin_c: /\bvitamin c\d*\b/i,
}

/** The order that decides which active a product counts as, since it can hold only one. */
const ACTIVE_ORDER: ActiveClass[] = [...NIGHT_ACTIVES, ...MORNING_ACTIVES]

/** An ingredients list has at least this many entries; fewer is a highlights line or a stray paste. */
const MIN_ENTRIES = 5
/** Longer than any real list: a whole page was pasted. */
export const MAX_LIST = 20_000
const MAX_NAME = 200

/** Plain letters and single spaces, so "Rétinol" and a word broken over two lines still match. */
const plain = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f\u00ad\u200b-\u200d\u2060\ufeff]/g, '').replace(/\s+/g, ' ')

/** Scripts these patterns can't read: Cyrillic, Chinese, Japanese and Korean. */
const OTHER_SCRIPT = /[\u0400-\u04ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
/** Signs that the rest is somewhere else. */
const CUT_OFF = /(…|\.\.\.)|([,;•·&]|\b(and|etc\.?))\s*$|\b(read|show|see|view|load) (more|all|full)\b|(\band|&|\+ ?\d+) (more|others)\b/i
/** A chosen few, or what a product leaves out. */
const SELECTED = /\b(key|hero|star|main|featured|notable) (active )?ingredients?|\b(free (from|of)|formulated without)\b/i
/** Half of a drug label: the actives are listed apart. */
const OTHER_HALF = /\b(in-?active|non-?medicinal|other ingredients?)\b/i
/** The half that names them, with a strength: "Active ingredient: Zinc oxide 10%". */
const ACTIVE_HALF = /(?<!in-?)\bactive( ingredients?)?\b[^,%]{3,80}\d ?%/i

export const isOtherHalf = (text: string): boolean => OTHER_HALF.test(text)
export const isSelection = (text: string): boolean => SELECTED.test(text)
/** The separate entries of a list, however it was written. */
export const listEntries = (text: string): string[] => text.split(/[,;•·\n]/).filter((e) => /[a-z]/i.test(e))

/** Every strong active named in the text, the one that decides the plan first. */
export function activesNamed(text: string): ActiveClass[] {
  const words = plain(text)
  return ACTIVE_ORDER.filter((c) => ON_LIST[c].test(words))
}

/**
 * The strong actives on an ingredients list. Null unless the text is clearly
 * one whole list, so nobody is told "none found" about a list that was cut
 * short, hand-picked or only half there.
 */
export function activesOnList(text: string): ActiveClass[] | null {
  if (text.length > MAX_LIST || listEntries(text).length < MIN_ENTRIES) return null
  const words = plain(text)
  if (OTHER_SCRIPT.test(words) || CUT_OFF.test(words) || SELECTED.test(words)) return null
  const actives = activesNamed(words)
  if (actives.length === 0 && OTHER_HALF.test(words) && !ACTIVE_HALF.test(words)) return null
  return actives
}

/** What a product says it leaves out: "free from retinol", "salicylic acid-free". */
const LEFT_OUT = /\b(free (from|of)|without|contains? no|(does not|doesn.t) contain)\b[^,;.]*/gi
const FREE_OF_IT = /\b(\w+ acid-free|retin\w+ free|\w+-free)\b/gi

/**
 * The strong actives in text that isn't clearly a whole list. It can't show
 * there are none, but one it names still counts: an extra one is easy to
 * change, while a missed one breaks the plan's safety rules.
 */
export const activesOnPart = (text: string): ActiveClass[] =>
  activesNamed(plain(text.slice(0, MAX_LIST)).replace(LEFT_OUT, '').replace(FREE_OF_IT, ''))

/** The strong actives a product's name gives away, in the same order. */
export function activesInName(name: string): ActiveClass[] {
  const claims = plain(name.slice(0, MAX_NAME)).replace(/retin\w+[- ](free|alternative)/gi, '')
  return ACTIVE_ORDER.filter((c) => ON_LIST[c].test(claims) || IN_NAME[c]?.test(claims))
}

/** Both sets together, in the order that decides the plan. */
export const mergeActives = (a: ActiveClass[], b: ActiveClass[]): ActiveClass[] => ACTIVE_ORDER.filter((c) => a.includes(c) || b.includes(c))

/** A first guess at the routine step from a product's name; the person confirms it. */
export function guessStep(fullName: string): Step {
  const name = fullName.slice(0, MAX_NAME)
  if (/\bspf\b|sunscreen|sun ?(screen|cream|stick|fluid|serum)|\buv\b/i.test(name)) return 'protect'
  if (/cleans|\bwash\b|face ?wash|micellar|makeup remover/i.test(name)) return 'cleanse'
  if (/\b(eye|lip)\b|\bmist\b/i.test(name)) return 'other'
  if (activesInName(name).length > 0 || /serum|essence|ampoule|exfoliant|booster|treatment|peel|solution|\bpads?\b/i.test(name)) return 'treat'
  if (/toner/i.test(name)) return 'other'
  if (/moisturi[sz]|hydrat|cream|lotion|balm|baume|emulsion|ointment|sleeping mask/i.test(name)) return 'moisturise'
  return 'treat'
}

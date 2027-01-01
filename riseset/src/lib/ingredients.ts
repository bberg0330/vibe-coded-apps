import { MORNING_ACTIVES, NIGHT_ACTIVES, type ActiveClass, type Step } from '../engine/week.js'

/**
 * How each strong active is written on an ingredients list. Shops glue words
 * together ("GlycerinRetinol"), so these mostly don't ask for a word start:
 * naming an active that isn't there is a quick fix for the person, while
 * missing one breaks the plan's safety rules.
 */
const ON_LIST: Record<ActiveClass, RegExp> = {
  retinoid: /retr?in(ol|al|yl|oi|oate)|tretinoin|adapalene|tazarotene/i,
  bha: /(?<!acetyl)salicylic acid|betaine salicylate/i,
  aha: /glycolic acid|(?<!poly\s?)lactic acid|mandelic acid|ammonium (lactate|glycolate)/i,
  vitamin_c: /(?<!iso)ascorbic acid|ascorbyl (?!palmitate|stearate)|ascorbate\b|ascorbyl phosphate/i,
  benzoyl_peroxide: /benzoyl peroxide/i,
}

/** Short forms that only product names use. */
const IN_NAME: Partial<Record<ActiveClass, RegExp>> = {
  bha: /\bBHA\b/i,
  aha: /\bAHAs?\b|glycolic|lactic|mandelic/i,
  vitamin_c: /\bvitamin c\d*\b/i,
}

/** The order that decides which active a product counts as, since it can hold only one. */
const ACTIVE_ORDER: ActiveClass[] = [...NIGHT_ACTIVES, ...MORNING_ACTIVES]

/** An ingredients list has at least this many entries; fewer is a highlights line or a stray paste. */
const MIN_ENTRIES = 5

const isInactiveOnly = (text: string) => /inactive ingredient/i.test(text) && !/(?<!in)active ingredient/i.test(text)

/**
 * The strong actives on an ingredients list, the one that decides the plan
 * first. Null when the text isn't a whole list, so nobody is told "none found"
 * about a list we couldn't read.
 */
export function activesOnList(text: string): ActiveClass[] | null {
  const entries = text.split(/[,;•·\n]/).filter((e) => /[a-z]/i.test(e))
  if (entries.length < MIN_ENTRIES || isInactiveOnly(text)) return null
  return ACTIVE_ORDER.filter((c) => ON_LIST[c].test(text))
}

/** The strong actives a product's name gives away, in the same order. */
export function activesInName(name: string): ActiveClass[] {
  const claims = name.replace(/retin\w+[- ](free|alternative)/gi, '')
  return ACTIVE_ORDER.filter((c) => ON_LIST[c].test(claims) || IN_NAME[c]?.test(claims))
}

/** Both sets together, in the order that decides the plan. */
export const mergeActives = (a: ActiveClass[], b: ActiveClass[]): ActiveClass[] => ACTIVE_ORDER.filter((c) => a.includes(c) || b.includes(c))

/** A first guess at the routine step from a product's name; the person confirms it. */
export function guessStep(name: string): Step {
  if (/\bspf\b|sunscreen|sun ?(screen|cream|stick|fluid|serum)|\buv\b/i.test(name)) return 'protect'
  if (/cleans|\bwash\b|face ?wash|micellar|makeup remover/i.test(name)) return 'cleanse'
  if (/\b(eye|lip)\b|\bmist\b/i.test(name)) return 'other'
  if (activesInName(name).length > 0 || /serum|essence|ampoule|exfoliant|booster|treatment|peel|solution|\bpads?\b/i.test(name)) return 'treat'
  if (/toner/i.test(name)) return 'other'
  if (/moisturi[sz]|hydrat|cream|lotion|balm|baume|emulsion|ointment|sleeping mask/i.test(name)) return 'moisturise'
  return 'treat'
}

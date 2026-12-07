/** The onboarding quiz: questions, answers, and how answers become a profile. */

export type Concern = 'breakouts' | 'texture' | 'dark_spots' | 'redness' | 'dryness' | 'oiliness' | 'fine_lines' | 'pores'
export type SkinType = 'dry' | 'normal' | 'combination' | 'oily' | 'changes'
export type Reactivity = 'often' | 'sometimes' | 'rarely'
export type Pregnancy = 'yes' | 'no' | 'prefer_not'

export type QuizAnswers = {
  concerns: Concern[]
  skinType: SkinType | null
  reactivity: Reactivity | null
  pregnancy: Pregnancy | null
  morningReminder: number
  eveningReminder: number
}

export const EMPTY_ANSWERS: QuizAnswers = {
  concerns: [],
  skinType: null,
  reactivity: null,
  pregnancy: null,
  morningReminder: 7 * 60 + 30,
  eveningReminder: 21 * 60 + 30,
}

export const MAX_CONCERNS = 3

export const CONCERNS: { value: Concern; label: string }[] = [
  { value: 'breakouts', label: 'Breakouts' },
  { value: 'texture', label: 'Rough texture' },
  { value: 'dark_spots', label: 'Dark spots and marks' },
  { value: 'redness', label: 'Redness' },
  { value: 'dryness', label: 'Dryness' },
  { value: 'oiliness', label: 'Shine and oil' },
  { value: 'fine_lines', label: 'Fine lines' },
  { value: 'pores', label: 'Visible pores' },
]

export const SKIN_TYPES: { value: SkinType; label: string }[] = [
  { value: 'dry', label: 'Tight or flaky' },
  { value: 'normal', label: 'Comfortable all day' },
  { value: 'combination', label: 'Shiny only on my T-zone' },
  { value: 'oily', label: 'Shiny all over' },
  { value: 'changes', label: 'It changes a lot' },
]

export const REACTIVITY: { value: Reactivity; label: string }[] = [
  { value: 'often', label: 'Yes, often' },
  { value: 'sometimes', label: 'Sometimes' },
  { value: 'rarely', label: 'Rarely' },
]

export const PREGNANCY: { value: Pregnancy; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'prefer_not', label: 'Prefer not to say' },
]

export const QUESTION_COUNT = 5

/** Whether the answer to question `step` (0-based) lets the user continue. */
export function canContinue(step: number, a: QuizAnswers): boolean {
  switch (step) {
    case 0:
      return a.concerns.length > 0
    case 1:
      return a.skinType !== null
    case 2:
      return a.reactivity !== null
    case 3:
      return a.pregnancy !== null
    default:
      return a.morningReminder < a.eveningReminder
  }
}

/** Adds or removes a concern, keeping at most three. */
export function toggleConcern(current: Concern[], concern: Concern): Concern[] {
  if (current.includes(concern)) return current.filter((c) => c !== concern)
  return current.length >= MAX_CONCERNS ? current : [...current, concern]
}

/**
 * The profile sent to PUT /api/me. "Prefer not to say" is treated as
 * pregnant so retinoids stay out, to be safe.
 */
export function toProfile(a: QuizAnswers, timeZone: string) {
  return {
    concerns: a.concerns,
    skinType: a.skinType,
    sensitive: a.reactivity === 'often' || a.reactivity === 'sometimes',
    pregnant: a.pregnancy !== 'no',
    morningReminder: a.morningReminder,
    eveningReminder: a.eveningReminder,
    timeZone,
  }
}

/** "07:30" <-> 450, for time inputs. */
export const minutesToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const timeToMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : NaN
}

/** The "Your skin" results, in plain language. */
export type SkinSummary = {
  title: string
  description: string
  goals: string
  goEasyOn: string
  goodFits: string
}

const TYPE_TITLE: Record<SkinType, string> = {
  dry: 'Dry',
  normal: 'Balanced',
  combination: 'Combination',
  oily: 'Oily',
  changes: 'Changeable',
}
const TYPE_DESCRIPTION: Record<SkinType, string> = {
  dry: 'Tight or flaky through the day, so moisture comes first.',
  normal: 'Comfortable most of the day, with room to add a treatment or two.',
  combination: 'Oily through your T-zone, comfortable elsewhere.',
  oily: 'Shiny all over by midday, so light textures suit you best.',
  changes: 'Your skin shifts with the seasons, so we’ll keep the routine flexible.',
}
const GOOD_FITS: Record<Concern, string> = {
  breakouts: 'BHA',
  texture: 'retinal',
  dark_spots: 'vitamin C',
  redness: 'azelaic acid',
  dryness: 'ceramides',
  oiliness: 'niacinamide',
  fine_lines: 'retinal',
  pores: 'niacinamide',
}

const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** Turns quiz answers into the plain-language "Your skin" summary. */
export function describeSkin(a: QuizAnswers): SkinSummary {
  const type = a.skinType ?? 'normal'
  const sensitive = a.reactivity === 'often' || a.reactivity === 'sometimes'
  const pregnant = a.pregnancy !== 'no'
  const title = sensitive ? `${TYPE_TITLE[type]}, a little sensitive` : TYPE_TITLE[type]
  const description = sensitive
    ? `${TYPE_DESCRIPTION[type]} It can react to strong products, so we’ll start gently.`
    : TYPE_DESCRIPTION[type]
  const labels = a.concerns.map((c) => CONCERNS.find((x) => x.value === c)!.label.toLowerCase())
  const goals = labels.length ? `Less ${list(labels)}` : 'A simple, steady routine'
  const fits = [...new Set(a.concerns.map((c) => GOOD_FITS[c]))]
    .filter((f) => !(pregnant && f === 'retinal'))
  if (type === 'dry' || sensitive) fits.push('ceramides')
  const goEasyOn = pregnant
    ? 'Retinoids: left out while you’re pregnant or not sure'
    : sensitive
      ? 'Exfoliating acids: once a week to start'
      : 'Strong actives: two nights a week to start'
  return { title, description, goals, goEasyOn, goodFits: list([...new Set(fits)]) || 'Gentle cleanser, moisturiser and SPF' }
}

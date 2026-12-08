import type { ActiveClass } from '../engine/week'

/** One block of an article: a paragraph, a myth with its fact, or a caution. */
export type Block = { p: string } | { myth: string; fact: string } | { caution: string }

export type Section = 'basics' | 'actives' | 'myths'

export type ArticleId =
  | 'basics' | 'how-much' | 'sunscreen'
  | 'retinoids' | 'vitamin-c' | 'acids' | 'recovery-nights'
  | 'niacinamide-vitamin-c' | 'overdoing'

export type Article = {
  id: ArticleId
  title: string
  /** One line for the "Picked for your week" card. */
  summary: string
  minutes: number
  section: Section
  /** The actives this article is about: drives "Actives on your shelf" and "In your routine". */
  actives?: ActiveClass[]
  body: Block[]
}

const PREGNANCY = 'Pregnant, or trying to be? Leave retinoids out and check with your doctor. Riseset skips them if you turn on the pregnancy setting.'

/**
 * The Learn articles (v1: bundled with the app, so they work offline). Cosmetic
 * language only ("for", "helps skin look"), never treatment claims, and no
 * "reviewed by" line until an advisor has actually reviewed them.
 */
export const ARTICLES: Article[] = [
  {
    id: 'basics',
    title: 'Cleanse, moisturise, protect: the three that matter',
    summary: 'The three steps every routine is built on, and why the rest is optional.',
    minutes: 3,
    section: 'basics',
    body: [
      { p: 'Most of what skin needs comes down to three steps. Cleanse to wash off sunscreen, oil and the day. Moisturise to keep water in, so skin feels soft and comfortable. Protect with sunscreen every morning, because daylight is the biggest reason skin looks tired and uneven over time.' },
      { p: 'Everything else, from retinoids to acids and serums, is an extra. Extras are worth having, but only on top of the three. A gentle cleanser, a moisturiser you like and a sunscreen you’ll actually wear will do more than a shelf of actives used on and off.' },
      { myth: 'Myth: more steps means better skin', fact: 'More steps mostly means more chances to irritate. A short routine you keep up beats a long one you skip.' },
    ],
  },
  {
    id: 'how-much',
    title: 'How much product is enough?',
    summary: 'Rough amounts for each step, so nothing goes to waste or gets overdone.',
    minutes: 2,
    section: 'basics',
    body: [
      { p: 'Cleanser: a pea-sized amount, massaged onto damp skin for about 30 seconds. Moisturiser: a small almond-sized amount for the face, more if skin feels tight. Retinoid: one pea for the whole face. Serums: two or three drops.' },
      { p: 'Sunscreen is the one to be generous with. For face and neck, think two finger-lengths of lotion. Most people use about half that, which gives much less protection than the label says.' },
      { myth: 'Myth: more retinoid works faster', fact: 'A bigger blob mostly means more dryness. One pea, spread thin, is plenty.' },
    ],
  },
  {
    id: 'sunscreen',
    title: 'Sunscreen every morning: how much and why',
    summary: 'Why sunscreen is the step that matters most, and how to make it stick.',
    minutes: 2,
    section: 'basics',
    body: [
      { p: 'Daylight is behind most of the dullness, uneven tone and fine lines people try to fix with other products. Sunscreen every morning, cloudy days included, protects everything else you do.' },
      { p: 'Use two finger-lengths for face and neck, as the last step of your morning. If you’re outside for a while, top up every two hours. Retinoids and acids make skin more sensitive to the sun, so on a routine with actives it matters even more.' },
      { myth: 'Myth: makeup with SPF is enough', fact: 'You’d need far more foundation than anyone wears to get the protection on the label. Use sunscreen underneath.' },
    ],
  },
  {
    id: 'retinoids',
    title: 'Retinal and retinol, explained',
    summary: 'What retinoids do, how retinal and retinol differ, and how to start.',
    minutes: 4,
    section: 'actives',
    actives: ['retinoid'],
    body: [
      { p: 'Retinoids help skin look smoother and more even. Retinol and retinal are both gentle forms you can buy without a prescription. Your skin converts retinol into retinal and then into the active form, so retinal works with one step fewer and tends to feel stronger at the same strength.' },
      { p: 'Start low and slow: two nights a week, each followed by a recovery night. That’s how Riseset plans it. Some dryness or flaking in the first weeks is common. If skin stings or turns red, take a few recovery nights; the Week tab can do that for you.' },
      { p: 'Retinoids break down in sunlight, so they belong at night, with sunscreen every morning.' },
      { caution: PREGNANCY },
    ],
  },
  {
    id: 'vitamin-c',
    title: 'Vitamin C in the morning',
    summary: 'Why vitamin C goes on in the morning, under sunscreen.',
    minutes: 2,
    section: 'actives',
    actives: ['vitamin_c'],
    body: [
      { p: 'Vitamin C is an antioxidant that helps skin look brighter and more even. It works best in the morning, after cleansing and before moisturiser and sunscreen, where it backs up your sunscreen through the day.' },
      { p: 'It can tingle a little at first. If it stings, use it every other morning for a couple of weeks. Keep the bottle closed and out of the light: if it turns dark orange, it has gone off.' },
    ],
  },
  {
    id: 'acids',
    title: 'BHA and exfoliating acids',
    summary: 'How BHA and AHA acids differ, and why they never share a night with a retinoid.',
    minutes: 3,
    section: 'actives',
    actives: ['bha', 'aha'],
    body: [
      { p: 'Exfoliating acids lift away dull surface skin so it looks brighter and smoother. AHAs, like glycolic and lactic acid, work on the surface. BHA (salicylic acid) also works in pores, so it suits skin that looks congested.' },
      { p: 'Acids make skin more sensitive to the sun, so they go on at night. Riseset never puts an acid and a retinoid on the same night, and follows each active night with a recovery night.' },
      { myth: 'Myth: if it doesn’t tingle, it isn’t working', fact: 'Stinging is irritation, not progress. Skip a night if it stings.' },
    ],
  },
  {
    id: 'recovery-nights',
    title: 'Why a recovery night follows every retinal night',
    summary: 'What retinal does overnight, and why your skin needs a night off afterwards.',
    minutes: 2,
    section: 'actives',
    actives: ['retinoid'],
    body: [
      { p: 'Retinal helps skin look smoother and more even over time, but for the first few months it can also leave skin feeling dry, tight or flaky.' },
      { p: 'A recovery night gives your skin time to settle: just cleanser and a good moisturiser. A moisturiser with ceramides helps skin feel comfortable again.' },
      { myth: 'Myth: more nights means faster results', fact: 'Starting slowly gets you there sooner, because you don’t have to stop when your skin gets irritated.' },
      { caution: PREGNANCY },
    ],
  },
  {
    id: 'niacinamide-vitamin-c',
    title: 'Niacinamide and vitamin C are fine together',
    summary: 'An old warning about mixing them, and why you can ignore it.',
    minutes: 2,
    section: 'myths',
    body: [
      { p: 'You may have read that niacinamide and vitamin C cancel each other out. That idea comes from old lab tests with pure ingredients at high heat, not from skincare as people use it.' },
      { p: 'In a normal routine they sit happily together, in one product or layered. If the combination ever makes your skin flush, use them at different times of day.' },
      { myth: 'Myth: they cancel each other out', fact: 'Modern formulas are stable together. Use both if you like them.' },
    ],
  },
  {
    id: 'overdoing',
    title: 'Signs you’re overdoing actives',
    summary: 'How to tell when skin needs a break, and what to do about it.',
    minutes: 2,
    section: 'myths',
    actives: ['retinoid', 'aha', 'bha'],
    body: [
      { p: 'Skin that feels tight, looks shiny but flaky, stings when you put on moisturiser, or turns red is telling you it needs a break. It happens to almost everyone who starts actives.' },
      { p: 'Take a few recovery nights: cleanser and moisturiser only, and sunscreen in the morning. In Riseset, tell the Week tab your skin feels tight or red and it plans them for you. Then start again more slowly.' },
      { caution: 'Still stinging after 3 days, or swelling or blistering? Stop your actives and see a dermatologist.' },
      { caution: PREGNANCY },
    ],
  },
]

import { activesOnPart, activesInName, activesOnList, guessStep } from './ingredients'

describe('strong actives on an ingredients list', () => {
  const list = (...extra: string[]) => ['Water', 'Glycerin', 'Dimethicone', 'Phenoxyethanol', 'Xanthan Gum', ...extra].join(', ')

  it.each([
    ['Retinol', ['retinoid']],
    ['Retinal', ['retinoid']],
    ['Retinyl Palmitate', ['retinoid']],
    ['Hydroxypinacolone Retinoate', ['retinoid']],
    ['Adapalene', ['retinoid']],
    ['Trifarotene', ['retinoid']],
    ['Vitamin A Palmitate', ['retinoid']],
    ['Rétinol', ['retinoid']],
    ['Ret\u00adinol', ['retinoid']],
    ['Salicylic Acid', ['bha']],
    ['Salicylic\nAcid', ['bha']],
    ['Acide salicylique', ['bha']],
    ['Betaine Salicylate', ['bha']],
    ['Glycolic Acid', ['aha']],
    ['Lactic Acid', ['aha']],
    ['Ascorbic Acid', ['vitamin_c']],
    ['Ascorbyl Glucoside', ['vitamin_c']],
    ['Tetrahexyldecyl Ascorbate', ['vitamin_c']],
    ['Benzoyl Peroxide', ['benzoyl_peroxide']],
  ])('finds %s', (ingredient, actives) => {
    expect(activesOnList(list(ingredient))).toEqual(actives)
    expect(activesOnList(list(ingredient.toUpperCase()))).toEqual(actives)
  })

  it.each(['Bakuchiol', 'Sodium Lauroyl Lactylate', 'Ethylhexyl Salicylate', 'Ascorbyl Palmitate', 'Polylactic Acid', 'Azelaic Acid'])('doesn’t count %s', (ingredient) => {
    expect(activesOnList(list(ingredient))).toEqual([])
  })

  it('finds an active a shop glued to its neighbour', () => {
    expect(activesOnList('Water, GlycerinRetinol, Dimethicone, Squalane, Phenoxyethanol')).toEqual(['retinoid'])
  })

  it('puts the active that decides the plan first', () => {
    expect(activesOnList(list('Ascorbic Acid', 'Glycolic Acid', 'Salicylic Acid', 'Retinol'))).toEqual(['retinoid', 'bha', 'aha', 'vitamin_c'])
  })

  it('doesn’t claim anything about text that isn’t a whole list', () => {
    expect(activesOnList('')).toBeNull()
    expect(activesOnList(`${list()},`)).toBeNull()
    expect(activesOnList('Ceramides, hyaluronic acid')).toBeNull()
    expect(activesOnList(`Inactive ingredients: ${list()}`)).toBeNull()
    for (const text of [`${list()}...`, `${list()} and more`, `${list()} +12 more`, `${list()}, etc.`, `${list()}, and`, `${list()} •`, `${list()} Read more`, `Key ingredients: ${list()}`, `Free from: ${list()}`, `Inactive: ${list()}`, `Other ingredients: ${list()}`, `${list()}, レチノール`])
      expect(activesOnList(text)).toBeNull()
    expect(activesOnList(`Active ingredient: Zinc oxide 10%\nInactive ingredients: ${list()}`)).toEqual([])
    expect(activesOnList(`Active ingredient: Salicylic acid 2%\nInactive ingredients: ${list()}`)).toEqual(['bha'])
  })
})

describe('strong actives in part of a list', () => {
  it.each([
    ['Water, Glycerin, Retinol...', ['retinoid']],
    ['Key ingredients: Squalane, Salicylic Acid', ['bha']],
    ['Water, Retinol, Squalane... Free from parabens', ['retinoid']],
    ['Water, Retinol free from parabens', ['retinoid']],
    ['Free\nfrom retinol, parabens', []],
    ['Water, Squalane, Retinol-free', []],
    ['Contains no retinol. Read more', []],
    ['Does not contain salicylic acid, fragrance', []],
    ['Salicylic acid-free, Glycolic Acid', ['aha']],
    ['', []],
  ])('%s', (text, actives) => expect(activesOnPart(text)).toEqual(actives))
})

describe('guesses from a product’s name', () => {
  it.each([
    ['2% BHA Liquid Exfoliant', 'treat', ['bha']],
    ['Retrinal 0.1 Intensive Cream', 'treat', ['retinoid']],
    ['AHA 30% + BHA 2% Peeling Solution', 'treat', ['bha', 'aha']],
    ['Differin Gel', 'treat', ['retinoid']],
    ['Retinol-Free Night Cream', 'moisturise', []],
    ['Moisturizing Cream', 'moisturise', []],
    ['Hydrating Facial Cleanser', 'cleanse', []],
    ['Daily Moisturizer SPF 30', 'protect', []],
    ['Retinol Eye Cream', 'other', ['retinoid']],
  ])('%s', (name, step, actives) => {
    expect(guessStep(name)).toBe(step)
    expect(activesInName(name)).toEqual(actives)
  })
})

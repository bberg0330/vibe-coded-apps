import { cardId, cards, type Card } from './cards'
import { makeExercise } from './exercise'
import { reviewCards, type Answer, type Review } from './schedule'

const NOW = 1_800_000_000_000

/** A small seeded generator, so a failure repeats. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return seed / 4_294_967_296
  }
}

function make(deck: Card[], levels: Record<string, Review> = {}, seed = 1, length = 8) {
  const reviews = new Map(Object.entries(levels))
  return makeExercise({ deck, length, reviews, now: NOW, random: seeded(seed) }).map(cardId)
}

test('uses only the notes taught, and never the same one twice in a row', () => {
  const deck = cards('treble', 'E5 F5 G5')
  for (let seed = 0; seed < 200; seed++) {
    const exercise = make(deck, {}, seed)
    expect(exercise).toHaveLength(8)
    expect(new Set(exercise)).toEqual(new Set(deck.map(cardId)))
    exercise.forEach((id, i) => expect(id).not.toBe(exercise[i - 1]))
  }
})

test('every due note appears, even a well-known one among many', () => {
  const deck = cards('treble', 'E4 F4 G4 A4 B4 C5 D5 E5')
  for (let seed = 0; seed < 200; seed++) {
    expect(new Set(make(deck, { 'treble:E5': { level: 5, dueAt: NOW, missed: false } }, seed)).size).toBe(8)
  }
})

test('when due notes do not all fit, the least known go in', () => {
  const deck = cards('treble', 'E5 F5 G5')
  const levels = {
    'treble:E5': { level: 3, dueAt: NOW, missed: false },
    'treble:G5': { level: 1, dueAt: NOW, missed: false },
  }
  for (let seed = 0; seed < 50; seed++) {
    expect(new Set(make(deck, levels, seed, 2))).toEqual(new Set(['treble:F5', 'treble:G5']))
  }
})

/** A drill just played on new notes: each was right first time except the missed one, put right a minute later. */
function afterMissing(missed: string, played: string[]): Record<string, Review> {
  const at = NOW - 60_000
  const log: Answer[] = played.map((pitch) => ({
    id: pitch,
    cardId: `treble:${pitch}`,
    instrument: 'guitar',
    firstTry: pitch !== missed,
    at,
  }))
  log.push({ ...log.find(({ id }) => id === missed)!, id: 'again', firstTry: true, at: NOW })
  return Object.fromEntries(reviewCards(log, NOW))
}

test('a note missed in the last drill comes up more often in the next', () => {
  const pitches = ['E5', 'F5', 'G5', 'B4']
  const reviews = afterMissing('G5', pitches)
  const all = Array.from({ length: 200 }, (_, seed) =>
    make(cards('treble', pitches.join(' ')), reviews, seed),
  ).flat()
  const count = (id: string) => all.filter((other) => other === id).length
  expect(count('treble:G5')).toBeGreaterThan(1.5 * count('treble:E5'))
})

test('notes not yet seen never crowd out a missed one', () => {
  const deck = cards('treble', 'E4 F4 G4 A4 B4 C5 D5 F5 G5 A5 B5 E5')
  const reviews = afterMissing('E5', ['E5'])
  for (let seed = 0; seed < 200; seed++) expect(make(deck, reviews, seed)).toContain('treble:E5')
})

test('a note listed twice is still one note', () => {
  const deck = [...cards('treble', 'E5 F5'), ...cards('treble', 'E5')]
  for (let seed = 0; seed < 50; seed++) {
    make(deck, {}, seed).forEach((id, i, all) => expect(id).not.toBe(all[i - 1]))
  }
})

test('one note taught makes a drill of that note', () => {
  expect(make(cards('treble', 'E5'), {}, 1, 3)).toEqual(['treble:E5', 'treble:E5', 'treble:E5'])
})

test('nothing taught is a mistake in the caller', () => {
  expect(() => make([])).toThrow('at least one card')
})

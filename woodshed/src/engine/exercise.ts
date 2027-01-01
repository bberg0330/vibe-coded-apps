import { cardId, type Card } from './cards'
import { dueCards, reviewOf, type Review } from './schedule'

type ExerciseOptions = {
  /** The notes the learner has been taught. An exercise never uses any other. */
  deck: readonly Card[]
  length: number
  reviews: ReadonlyMap<string, Review>
  now: number
  /** `Math.random`, or a fixed sequence in tests. */
  random: () => number
}

/**
 * Picks the notes for one drill. Every due card appears; if they don't all
 * fit, missed ones go first, then the least known. Missed cards also come up
 * most often, and no note comes twice in a row unless it is the only one taught.
 */
export function makeExercise({ deck, length, reviews, now, random }: ExerciseOptions): Card[] {
  if (deck.length === 0) throw new Error('An exercise needs at least one card')
  const taught = [...new Map(deck.map((card) => [cardId(card), card])).values()]
  const owed = new Set(dueCards(taught, reviews, now).slice(0, length))
  const exercise: Card[] = []
  while (exercise.length < length) {
    const previous = exercise.at(-1)
    const others = taught.length > 1 ? taught.filter((card) => card !== previous) : taught
    const mustStart = owed.size >= length - exercise.length
    const choices = mustStart ? others.filter((card) => owed.has(card)) : others
    const card = pickWeighted(choices, (choice) => frequency(reviewOf(choice, reviews)), random)
    exercise.push(card)
    owed.delete(card)
  }
  return exercise
}

/** How often a card should appear, relative to the others. */
function frequency({ level, missed }: Review): number {
  return missed ? 2 : 1 / (1 + level)
}

function pickWeighted<T>(choices: readonly T[], weight: (choice: T) => number, random: () => number): T {
  const total = choices.reduce((sum, choice) => sum + weight(choice), 0)
  let left = random() * total
  for (const choice of choices) {
    left -= weight(choice)
    if (left < 0) return choice
  }
  return choices.at(-1)!
}

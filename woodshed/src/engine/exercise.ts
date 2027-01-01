import type { Card } from './cards'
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
 * Picks the notes for one drill. Every due card appears (the least known
 * first, if they don't all fit), less-known cards appear more often, and no
 * note comes twice in a row unless it is the only one taught.
 */
export function makeExercise({ deck, length, reviews, now, random }: ExerciseOptions): Card[] {
  if (deck.length === 0) throw new Error('An exercise needs at least one card')
  const owed = new Set(dueCards(deck, reviews, now).slice(0, length))
  const exercise: Card[] = []
  while (exercise.length < length) {
    const previous = exercise.at(-1)
    const others = deck.length > 1 ? deck.filter((card) => card !== previous) : deck
    const mustStart = owed.size >= length - exercise.length
    const choices = mustStart ? others.filter((card) => owed.has(card)) : others
    const card = pickWeighted(choices, (choice) => 1 / (1 + reviewOf(choice, reviews).level), random)
    exercise.push(card)
    owed.delete(card)
  }
  return exercise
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

import type { Instrument } from '../music/instrument'
import { cardId, type Card } from './cards'

/** One finished note in a drill. Answers are only ever added, so two devices can merge theirs. */
export type Answer = {
  /** Made on the device, so the same answer sent twice is still one answer. */
  id: string
  cardId: string
  /** Not used for scheduling yet. Kept because it can't be recovered later. */
  instrument: Instrument
  /** The first note played was the right one. */
  firstTry: boolean
  /** Milliseconds since 1970. */
  at: number
}

/** How well a card is known, worked out from the answer log. */
export type Review = {
  /** 0 is new or just missed; each step up waits longer before the next review. */
  level: number
  dueAt: number
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** How long each level waits. The first wait is short so a new note returns within the same sitting. */
const WAIT = [0, 10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 21 * DAY]
const NEW: Review = { level: 0, dueAt: 0 }

/**
 * Replays the log. A first-try answer moves a card up a level, but only once
 * it is due: getting E right three times in one drill is one review, not
 * three. A miss sends it back to the start, whenever it happens.
 */
export function reviewCards(answers: readonly Answer[]): Map<string, Review> {
  const unique = [...new Map(answers.map((answer) => [answer.id, answer])).values()]
  const inOrder = unique.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  const reviews = new Map<string, Review>()
  for (const { cardId, firstTry, at } of inOrder) {
    const { level, dueAt } = reviews.get(cardId) ?? NEW
    if (!firstTry) {
      reviews.set(cardId, { level: 0, dueAt: at })
    } else if (at >= dueAt) {
      const next = Math.min(level + 1, WAIT.length - 1)
      reviews.set(cardId, { level: next, dueAt: at + WAIT[next]! })
    }
  }
  return reviews
}

/** A card with no answers yet counts as new, and is due. */
export function reviewOf(card: Card, reviews: ReadonlyMap<string, Review>): Review {
  return reviews.get(cardId(card)) ?? NEW
}

/** The cards worth practicing now, least known first. */
export function dueCards(deck: readonly Card[], reviews: ReadonlyMap<string, Review>, now: number): Card[] {
  return deck
    .map((card) => ({ card, review: reviewOf(card, reviews) }))
    .filter(({ review }) => review.dueAt <= now)
    .sort((a, b) => a.review.level - b.review.level || a.review.dueAt - b.review.dueAt)
    .map(({ card }) => card)
}

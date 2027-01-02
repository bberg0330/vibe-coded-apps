import type { InstrumentKind } from '../music/instrument'
import { cardId, type Card } from './cards'

/** One finished note in a drill. Answers are only ever added, so two devices can merge theirs. */
export type Answer = {
  /** Made on the device, so the same answer sent twice is still one answer. */
  id: string
  cardId: string
  /** Not used for scheduling yet. Kept because it can't be recovered later. */
  instrument: InstrumentKind
  /** The first note played was the right one, and its place wasn't shown before that. */
  firstTry: boolean
  /** Milliseconds since 1970. */
  at: number
}

/** How well a card is known, worked out from the answer log. */
export type Review = {
  /** 0 is new or missed; each step up waits longer before the next review. */
  level: number
  dueAt: number
  /** Missed, and not yet played right in a later sitting. These are the learner's weak notes. */
  missed: boolean
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** A note has to be right again after at least this long to count as remembered. */
const SITTING = 10 * MINUTE
/** How long each level waits before its next review. */
const WAIT = [0, SITTING, DAY, 3 * DAY, 7 * DAY, 21 * DAY]
const NEW: Review = { level: 0, dueAt: 0, missed: false }

/**
 * Replays the log up to `now`.
 *
 * - A first-try answer moves a card up a level, but only once it is due:
 *   getting E right three times in one drill is one review, not three.
 * - A miss sends the card back to the start and marks it missed. Getting it
 *   right later in the same sitting doesn't clear the mark.
 * - An answer stamped after `now` came from a device whose clock runs fast.
 *   It waits its turn, so it can't hide a miss that really happened later.
 */
export function reviewCards(answers: readonly Answer[], now: number): Map<string, Review> {
  const unique = [...new Map(answers.map((answer) => [answer.id, answer])).values()]
  const inOrder = unique
    .filter((answer) => answer.at <= now)
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  const reviews = new Map<string, Review>()
  for (const answer of inOrder) {
    const { level, dueAt } = reviews.get(answer.cardId) ?? NEW
    if (!answer.firstTry) {
      reviews.set(answer.cardId, { level: 0, dueAt: answer.at + SITTING, missed: true })
    } else if (answer.at >= dueAt) {
      const next = Math.min(level + 1, WAIT.length - 1)
      reviews.set(answer.cardId, { level: next, dueAt: answer.at + WAIT[next]!, missed: false })
    }
  }
  return reviews
}

/** A card with no answers yet counts as new, and is due. */
export function reviewOf(card: Card, reviews: ReadonlyMap<string, Review>): Review {
  return reviews.get(cardId(card)) ?? NEW
}

/** The cards worth practicing now: missed ones first, without waiting, then the least known. */
export function dueCards(deck: readonly Card[], reviews: ReadonlyMap<string, Review>, now: number): Card[] {
  return deck
    .map((card) => ({ card, review: reviewOf(card, reviews) }))
    .filter(({ review }) => review.missed || review.dueAt <= now)
    .sort(
      (a, b) =>
        Number(b.review.missed) - Number(a.review.missed) ||
        a.review.level - b.review.level ||
        a.review.dueAt - b.review.dueAt,
    )
    .map(({ card }) => card)
}

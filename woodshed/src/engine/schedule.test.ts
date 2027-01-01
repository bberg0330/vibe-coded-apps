import { cardId, cards } from './cards'
import { dueCards, reviewCards, type Answer } from './schedule'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const START = 1_800_000_000_000

let made = 0
function answer(card: string, firstTry: boolean, at: number): Answer {
  return { id: `answer-${made++}`, cardId: `treble:${card}`, instrument: 'guitar', firstTry, at }
}

test('each review waits longer than the last', () => {
  const log: Answer[] = []
  const waits: number[] = []
  let now = START
  for (let i = 0; i < 6; i++) {
    log.push(answer('E5', true, now))
    const { dueAt } = reviewCards(log).get('treble:E5')!
    waits.push((dueAt - now) / MINUTE)
    now = dueAt
  }
  expect(waits).toEqual([10, 1440, 3 * 1440, 7 * 1440, 21 * 1440, 21 * 1440])
})

test('right answers in the same drill count as one review', () => {
  const log = [0, 1, 2].map((minute) => answer('E5', true, START + minute * MINUTE))
  expect(reviewCards(log).get('treble:E5')).toEqual({ level: 1, dueAt: START + 10 * MINUTE })
})

test('a miss brings a card straight back, even before it was due', () => {
  const log = [
    answer('E5', true, START),
    answer('E5', true, START + DAY),
    answer('E5', false, START + DAY + 1),
  ]
  expect(reviewCards(log).get('treble:E5')).toEqual({ level: 0, dueAt: START + DAY + 1 })
})

test('merging two devices gives the same reviews in any order, with repeats', () => {
  const log = [
    answer('E5', true, START),
    answer('E5', false, START + MINUTE),
    answer('F5', true, START + MINUTE),
    answer('E5', true, START + 2 * MINUTE),
  ]
  expect(reviewCards([...log.toReversed(), ...log])).toEqual(reviewCards(log))
})

test('due cards come least known first and leave out the ones still waiting', () => {
  const deck = cards('treble', 'E5 F5 G5 B4')
  const reviews = reviewCards([
    answer('E5', true, START),
    answer('F5', true, START + DAY),
    answer('G5', false, START),
  ])
  const due = dueCards(deck, reviews, START + DAY)
  expect(due.map(cardId)).toEqual(['treble:B4', 'treble:G5', 'treble:E5'])
})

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
    const { dueAt } = reviewCards(log, now).get('treble:E5')!
    waits.push((dueAt - now) / MINUTE)
    now = dueAt
  }
  expect(waits).toEqual([10, 1440, 3 * 1440, 7 * 1440, 21 * 1440, 21 * 1440])
})

test('right answers in the same drill count as one review', () => {
  const log = [0, 1, 2].map((minute) => answer('E5', true, START + minute * MINUTE))
  expect(reviewCards(log, START + DAY).get('treble:E5')).toMatchObject({
    level: 1,
    dueAt: START + 10 * MINUTE,
  })
})

test('a miss stays a weak note through the rest of the drill, until it is right in a later one', () => {
  const log = [
    answer('E5', true, START),
    answer('E5', true, START + DAY),
    answer('E5', false, START + 2 * DAY),
  ]
  const missed = START + 2 * DAY
  expect(reviewCards(log, missed).get('treble:E5')).toMatchObject({ level: 0, missed: true })

  log.push(answer('E5', true, missed + MINUTE))
  expect(reviewCards(log, missed + MINUTE).get('treble:E5')).toMatchObject({ level: 0, missed: true })

  log.push(answer('E5', true, missed + 15 * MINUTE))
  expect(reviewCards(log, missed + 15 * MINUTE).get('treble:E5')).toMatchObject({ level: 1, missed: false })
})

test('merging two devices gives the same reviews in any order, with repeats', () => {
  const log = [
    answer('E5', true, START),
    answer('E5', false, START + MINUTE),
    answer('F5', true, START + MINUTE),
    answer('E5', true, START + 2 * MINUTE),
  ]
  const now = START + DAY
  expect(reviewCards([...log.toReversed(), ...log], now)).toEqual(reviewCards(log, now))
})

test('an answer from a device with a fast clock cannot hide a real miss', () => {
  const log = [answer('E5', true, START + 30 * DAY), answer('E5', false, START)]
  expect(reviewCards(log, START + DAY).get('treble:E5')).toMatchObject({ missed: true })
})

test('missed cards come first, then the least known, without the ones still waiting', () => {
  const deck = cards('treble', 'E5 F5 G5 B4')
  const now = START + DAY
  const reviews = reviewCards(
    [answer('E5', true, START), answer('F5', true, now), answer('G5', false, now)],
    now,
  )
  expect(dueCards(deck, reviews, now).map(cardId)).toEqual(['treble:G5', 'treble:B4', 'treble:E5'])
})

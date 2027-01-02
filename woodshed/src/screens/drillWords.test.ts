import { cards } from '../engine/cards'
import { MIDDLE_C, pianoKeys } from '../music/keyboard'
import { moveOn, play, showWhere, startDrill, type Drill } from '../engine/drill'
import { drillWords, notesToReview, pianoLine, resultWords } from './drillWords'

// As a guitar sounds them, an octave below where they are written.
const [LOW_E, E, F, G, HIGH_E] = [40, 64, 65, 67, 76]
const deck = cards('treble', 'E5 F5 G5')
const [e, f, g] = deck

/** Plays notes one after another, each once the marker has moved on. */
const playAll = (drill: Drill, ...notes: number[]) =>
  notes.reduce((state, midi) => play(moveOn(state), 'guitar', { midi }), drill)
const wordsAfter = (...notes: number[]) => {
  const { headline, detail } = drillWords(playAll(startDrill([e!, f!, g!, e!]), ...notes))
  return [headline, detail]
}

test('waits without hurry', () => {
  expect(wordsAfter()).toEqual(['Play the marked note', 'Take your time. I’ll wait.'])
})

test('counts right notes in a row, and doesn’t count one', () => {
  expect(wordsAfter(E)).toEqual(['Yes, that’s E', 'On to the next one.'])
  expect(wordsAfter(E, F, G)).toEqual(['Yes, that’s G', '3 in a row.'])
  expect(wordsAfter(E, F, E, G, LOW_E, E)).toEqual(['Yes, that’s E', 'That was the last one.'])
})

test('a wrong note says what it was and how to play the right one', () => {
  expect(wordsAfter(F)).toEqual(['That was F', 'You want E: the thinnest string, no fingers down.'])
  expect(wordsAfter(E, 66)).toEqual(['That was F sharp', 'You want F: the thinnest string, 1st fret.'])
  expect(wordsAfter(E, F, F - 1)).toEqual(['That was E', 'You want G: the thinnest string, 3rd fret.'])
})

test('the right letter in the wrong octave says which way, then how to quiet the string', () => {
  const low = ['That was a lower E', 'You want the higher one, on the thinnest string.']
  expect(wordsAfter(LOW_E)).toEqual(low)
  expect(wordsAfter(LOW_E, LOW_E)).toEqual([
    'I still hear the lower E',
    'Rest your hand on the strings to quiet them. Then try again.',
  ])
  expect(wordsAfter(LOW_E, F, LOW_E)).toEqual(low)
  expect(wordsAfter(HIGH_E)[0]).toBe('That was a higher E')
})

test('shows where until something is played', () => {
  const onF = moveOn(playAll(startDrill([e!, f!]), E))
  expect(drillWords(showWhere(onF))).toEqual({
    state: 'listening',
    headline: 'Find F here',
    detail: 'Thinnest string: press just left of the 1st fret (metal bar).',
  })
  expect(drillWords(playAll(showWhere(onF), G)).headline).toBe('That was G')
  expect(drillWords(showWhere(playAll(onF, G))).headline).toBe('Find F here')
  expect(drillWords(showWhere(startDrill([e!]))).detail).toBe('Pluck the thinnest string. No fingers down.')
})

test('on the piano, says where a key is from the nearest C below it', () => {
  const [PIANO_E, PIANO_F] = [E + 12, F + 12]
  const keys = pianoKeys(MIDDLE_C, 15)
  const start = startDrill([e!, f!])
  const wordsFor = (drill: Drill) => drillWords(drill, keys)
  const after = (midi: number) => wordsFor(play(start, 'piano', { midi }))

  expect(wordsFor(start)).toMatchObject({ state: 'ready' })
  expect(wordsFor(showWhere(start))).toEqual({
    state: 'ready',
    headline: 'Find E here',
    detail: 'It’s two white keys right of the second C.',
  })
  expect(after(PIANO_F)).toEqual({
    state: 'wrong',
    headline: 'That was F',
    detail: 'You want E: two white keys right of the second C.',
  })
  expect(after(PIANO_E - 12)).toMatchObject({
    headline: 'That was a lower E',
    detail: 'You want the higher one, two white keys right of the second C.',
  })
  // No string is left ringing.
  const twice = play(play(start, 'piano', { midi: PIANO_E - 12 }), 'piano', { midi: PIANO_E - 12 })
  expect(wordsFor(twice).headline).toBe('That was a lower E')

  const line = (drill: Drill) => pianoLine(drill, keys)
  const lineAfter = (midi: number) => line(play(start, 'piano', { midi }))
  expect(line(start)).toBeNull()
  expect(line(showWhere(start))).toBe('Find E here')
  expect(lineAfter(PIANO_E)).toBe('Yes, that’s E')
  expect(lineAfter(PIANO_F)).toBe('That was F. You want E.')
  expect(lineAfter(PIANO_E - 12)).toBe('That was a lower E. Go higher.')
})

test('the result names the notes that need another look', () => {
  const start = startDrill([e!, f!, g!])
  const result = (...notes: number[]) => resultWords(playAll(start, ...notes), false)
  expect(result(E, F, G)).toBe('Every one was right the first time. Coming back tomorrow helps them stick.')
  expect(result(E, G, F, E, G)).toBe(
    '1 was right the first time. F and G needed another look, so they’ll come up more often next time.',
  )
  expect(result(E, G, F, G)).toBe(
    '2 were right the first time. F needed another look, so it’ll come up more often next time.',
  )
  expect(result(F, E, G, F, E, G)).toMatch(/^None were right the first time\. E, F and G needed/)
})

test('the result promises nothing if the answers weren’t saved', () => {
  expect(resultWords(playAll(startDrill([e!]), E), true)).toBe(
    'Every one was right the first time. This device couldn’t save your answers, so the next drill won’t know about them.',
  )
})

test('goes over the missed notes, or all of them', () => {
  const start = startDrill([g!, e!, f!])
  const letters = (...notes: number[]) =>
    notesToReview(playAll(start, ...notes), deck)
      .map(({ letter }) => letter)
      .join('')
  expect(letters(E, G, E, F)).toBe('G')
  expect(letters(G, E, F)).toBe('EFG')
})

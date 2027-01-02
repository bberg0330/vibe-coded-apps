import { cards } from './cards'
import {
  forgetHeard,
  hideWhere,
  isFinished,
  isJustRight,
  missedCards,
  moveOn,
  play,
  showWhere,
  startDrill,
  streak,
  type Drill,
} from './drill'

// As a guitar sounds them, an octave below where they are written.
const [LOW_E, E, F, G] = [40, 64, 65, 67]
const [e, f, g] = cards('treble', 'E5 F5 G5')
const drill = startDrill([e!, f!, g!, e!])

/** Plays notes one after another, each once the marker has moved on. */
const playAll = (start: Drill, ...notes: number[]) =>
  notes.reduce((state, midi) => playAtOnce(moveOn(state), midi), start)
const playAtOnce = (state: Drill, midi: number) => play(state, 'guitar', { midi })

test('waits on a note until it is right, however many tries it takes', () => {
  const wrong = playAll(drill, F, G, F)
  expect(wrong.position).toBe(0)
  expect(wrong.heard!.outcome).toBe('wrong')
  const right = playAll(wrong, E)
  expect(isJustRight(right)).toBe(true)
  expect(right.firstTries).toEqual([false])
  expect(moveOn(right)).toMatchObject({ position: 1, heard: null, isMissed: false })
})

test('moves on only after a right note', () => {
  expect(moveOn(drill)).toBe(drill)
  const wrong = playAll(drill, F)
  expect(moveOn(wrong)).toBe(wrong)
})

test('the right letter in the wrong octave is a miss', () => {
  const low = playAll(drill, LOW_E)
  expect(low).toMatchObject({ isMissed: true, isRepeat: false, heard: { outcome: 'octave' } })
  expect(playAll(low, LOW_E).isRepeat).toBe(true)
  expect(playAll(low, F, LOW_E).isRepeat).toBe(false)
})

test('a note that was wrong for the last card is not a repeat on this one', () => {
  const next = moveOn(playAll(drill, E))
  expect(playAll(next, E).isRepeat).toBe(false)
})

test('showing where a note is counts as a miss, and ends with the note', () => {
  const shown = showWhere(drill)
  expect(shown).toMatchObject({ showsWhere: true, isJustShown: true })
  const right = playAll(shown, E)
  expect(right).toMatchObject({ firstTries: [false], showsWhere: true })
  expect(moveOn(right).showsWhere).toBe(false)
  expect(hideWhere(shown)).toMatchObject({ showsWhere: false, isMissed: true })
  expect(showWhere(right)).toBe(right)
})

test('goes on to the next note early if it is played before the marker moves', () => {
  const both = playAtOnce(playAll(drill, E), F)
  expect(both).toMatchObject({ position: 1, firstTries: [true, true] })
})

test('a wrong note doesn’t count while the last one is still marked right', () => {
  const marked = playAll(drill, E)
  expect(playAtOnce(marked, E)).toEqual(marked)
  expect(playAtOnce(marked, G)).toMatchObject({ position: 0, firstTries: [true] })
  expect(playAll(marked, G).isMissed).toBe(true)
})

test('ignores a finger coming off a ringing string, for the next note too', () => {
  const lift = (state: Drill, midi: number) => play(state, 'guitar', { midi, wasPlucked: false })
  const onLastE = moveOn(playAll(drill, E, F, G))
  expect(lift(onLastE, E)).toBe(onLastE)
  const onG = moveOn(playAll(drill, E, F))
  expect(lift(onG, E)).toBe(onG)
  // Even off a note that came too soon to count.
  const early = moveOn(playAtOnce(playAll(drill, E), G))
  expect(lift(early, E)).toBe(early)
  const stillMarked = playAll(drill, E, F)
  expect(lift(stillMarked, E)).toBe(stillMarked)
})

test('grades a higher note even if its pluck was too soft to notice', () => {
  const onF = moveOn(playAll(drill, E))
  expect(isJustRight(play(onF, 'guitar', { midi: F, wasPlucked: false }))).toBe(true)
  expect(play(onF, 'guitar', { midi: G, wasPlucked: false }).isMissed).toBe(true)
})

test('finishes after the last note, and then hears nothing', () => {
  const last = playAll(drill, E, F, G, E)
  expect(isFinished(last)).toBe(false)
  const finished = moveOn(last)
  expect(isFinished(finished)).toBe(true)
  expect(playAtOnce(last, F)).toBe(last)
  expect(playAll(finished, F)).toBe(finished)
})

test('counts first tries in a row, and lists the missed notes once each', () => {
  expect(streak(drill)).toBe(0)
  const done = playAll(drill, F, E, F, E, G, F, E)
  expect(done.firstTries).toEqual([false, true, false, false])
  expect(streak(done)).toBe(0)
  expect(missedCards(done)).toEqual([e, g])
  expect(streak(playAll(drill, E, G, F, G, E))).toBe(2)
})

test('forgets a wrong note when the instrument changes, but still counts it as a miss', () => {
  const changed = forgetHeard(playAll(drill, LOW_E, LOW_E))
  expect(changed).toMatchObject({ heard: null, isRepeat: false, isMissed: true })
  expect(playAll(changed, E).firstTries).toEqual([false])
  const right = playAll(drill, E)
  expect(forgetHeard(right)).toBe(right)
})

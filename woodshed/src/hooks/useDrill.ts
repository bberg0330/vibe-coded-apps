import { useEffect, useRef, useState } from 'react'
import { createDeviceProgressStore } from '../data/deviceProgressStore'
import { cardId, type Card } from '../engine/cards'
import {
  hideWhere,
  isFinished,
  isJustRight,
  moveOn,
  play,
  showWhere,
  startDrill,
  type Drill,
} from '../engine/drill'
import { makeExercise } from '../engine/exercise'
import { reviewCards, type Answer } from '../engine/schedule'
import { useMicrophone } from './useMicrophone'

/** How long a right note stays marked before the next one is asked for. */
const MARKED_MS = 900

const store = createDeviceProgressStore()

/**
 * A drill on a guitar heard by the microphone. Every note played right is saved
 * at once, so stopping early loses nothing. If the microphone goes away, the
 * drill waits on the same note until it is back. Nothing counts while there is
 * no music to read.
 */
export function useDrill(deck: readonly Card[], length: number, hasMusic: boolean) {
  const { microphone, problem, turnOn, turnOff } = useMicrophone()
  const [drill, setDrill] = useState<Drill | null>(null)
  const [hasUnsaved, setHasUnsaved] = useState(false)
  /** The newest drill, for notes that come faster than React draws. */
  const latest = useRef<Drill | null>(null)
  const answers = useRef<Answer[]>([])

  useEffect(() => {
    store.loadAnswers().then(
      (saved) => answers.current.push(...saved),
      // Every note is then practiced as if it were new.
      () => {},
    )
  }, [])

  function change(next: Drill) {
    latest.current = next
    setDrill(next)
  }

  function begin() {
    const now = Date.now()
    const reviews = reviewCards(answers.current, now)
    change(startDrill(makeExercise({ deck, length, reviews, now, random: Math.random })))
    setHasUnsaved(false)
  }

  function save(card: Card, firstTry: boolean) {
    const answer: Answer = {
      id: crypto.randomUUID(),
      cardId: cardId(card),
      instrument: 'guitar',
      firstTry,
      at: Date.now(),
    }
    store.saveAnswer(answer).then(
      () => answers.current.push(answer),
      () => setHasUnsaved(true),
    )
  }

  useEffect(() => {
    if (!hasMusic) return
    return microphone?.onNote((note) => {
      const before = latest.current
      if (note.type !== 'on' || !before) return
      const after = play(before, 'guitar', note)
      change(after)
      if (after.firstTries.length > before.firstTries.length) {
        save(after.cards[after.position]!, after.firstTries[after.position]!)
      }
    })
  }, [microphone, hasMusic])

  const isMarked = drill !== null && isJustRight(drill)
  useEffect(() => {
    if (!isMarked) return
    const timer = setTimeout(() => {
      const next = moveOn(latest.current!)
      change(next)
      if (isFinished(next)) turnOff()
    }, MARKED_MS)
    return () => clearTimeout(timer)
    // A note played early keeps it marked, but for another note, which gets its own time.
  }, [isMarked, drill?.position])

  return {
    isListening: microphone !== null,
    problem,
    /** Null until the microphone is first asked for. */
    drill,
    /** An answer in this drill couldn't be saved. */
    hasUnsaved,
    /** Call it from a tap. Goes on with a drill that was interrupted. */
    listen() {
      if (!latest.current) begin()
      return turnOn()
    },
    /** Call it from a tap. The notes missed last time come up more often. */
    async playAgain() {
      await turnOn()
      begin()
    },
    showWhere: () => latest.current && change(showWhere(latest.current)),
    hideWhere: () => latest.current && change(hideWhere(latest.current)),
  }
}

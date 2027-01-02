import { useEffect, useRef, useState } from 'react'
import { createDeviceProgressStore } from '../data/deviceProgressStore'
import { cardId, type Card } from '../engine/cards'
import {
  forgetHeard,
  hideWhere,
  isJustRight,
  moveOn,
  play,
  showWhere,
  startDrill,
  type Drill,
} from '../engine/drill'
import { makeExercise } from '../engine/exercise'
import { reviewCards, type Answer } from '../engine/schedule'
import type { NoteEvent } from '../input/noteSource'
import type { InstrumentKind } from '../music/instrument'

/** How long a right note stays marked before the next one is asked for. */
const MARKED_MS = 900

const store = createDeviceProgressStore()

/**
 * A drill, its rules joined to the clock and the store. Give every note that is
 * played to `hear`. One played right is saved at once, so stopping early loses
 * nothing.
 */
export function useDrill(deck: readonly Card[], length: number) {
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

  function save(card: Card, instrument: InstrumentKind, firstTry: boolean) {
    const answer: Answer = {
      id: crypto.randomUUID(),
      cardId: cardId(card),
      instrument,
      firstTry,
      at: Date.now(),
    }
    store.saveAnswer(answer).then(
      () => answers.current.push(answer),
      () => setHasUnsaved(true),
    )
  }

  function hear(instrument: InstrumentKind, note: NoteEvent) {
    const before = latest.current
    if (note.type !== 'on' || !before) return
    const after = play(before, instrument, note)
    change(after)
    if (after.firstTries.length > before.firstTries.length) {
      save(after.cards[after.position]!, instrument, after.firstTries[after.position]!)
    }
  }

  const isMarked = drill !== null && isJustRight(drill)
  useEffect(() => {
    if (!isMarked) return
    const timer = setTimeout(() => change(moveOn(latest.current!)), MARKED_MS)
    return () => clearTimeout(timer)
    // A note played early keeps it marked, but for another note, which gets its own time.
  }, [isMarked, drill?.position])

  return {
    /** Null until it begins. */
    drill,
    /** An answer in this drill couldn't be saved. */
    hasUnsaved,
    /** Starts a new one. The notes missed before come up more often. */
    begin,
    hear,
    /** Call it when the learner changes instruments. */
    forgetHeard: () => latest.current && change(forgetHeard(latest.current)),
    showWhere: () => latest.current && change(showWhere(latest.current)),
    hideWhere: () => latest.current && change(hideWhere(latest.current)),
  }
}

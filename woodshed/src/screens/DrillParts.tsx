import type { ReactNode } from 'react'
import { Button } from '../components/Button'
import { Staff } from '../components/Staff'
import type { Card } from '../engine/cards'
import { isJustRight, type Drill } from '../engine/drill'
import type { Layout } from '../hooks/useLayout'
import { MIDDLE_C, OCTAVE } from '../music/keyboard'
import type { Score, StaffNote } from '../notation/score'

const NOTES_IN_MEASURE = 4

/** Where the piano starts in a drill. In each layout it reaches every note of the first lessons, where it is written. */
export const PIANO_START: Record<Layout, number> = {
  large: MIDDLE_C,
  sideways: MIDDLE_C + OCTAVE,
  upright: MIDDLE_C + OCTAVE,
}

/** What a drill needs on every instrument. */
export type PracticeProps = {
  drill: Drill
  deck: readonly Card[]
  onShowWhere: () => void
  onStop: () => void
  /** The music can be read from now on, or couldn't be loaded. */
  onLoaded: () => void
  onLoadFailed: () => void
}

type TopProps = {
  drill: Drill
  onStop: () => void
  /** Takes the place of the progress bar. */
  message?: ReactNode
  /** Goes after the count. */
  children?: ReactNode
}

/** The bar above the music. CSS class: .drill__top */
export function DrillTop({ drill, onStop, message, children }: TopProps) {
  return (
    <header className="drill__top">
      <Button variant="secondary" onClick={onStop}>
        Stop
      </Button>
      {message ?? <Progress drill={drill} />}
      <p className="drill__count">
        <span className="not-sideways">Note </span>
        {drill.position + 1} of {drill.cards.length}
      </p>
      {children}
    </header>
  )
}

/** How far through the drill the learner is, for the eye: the count beside it says the same. */
export function Progress({ drill: { cards, position } }: { drill: Drill }) {
  return (
    <div className="drill__progress" aria-hidden="true">
      {cards.map((_, index) => (
        <span
          key={index}
          className={index < position ? 'is-done' : index === position ? 'is-current' : undefined}
        />
      ))}
    </div>
  )
}

type MusicProps = Pick<PracticeProps, 'drill' | 'deck' | 'onLoaded' | 'onLoadFailed'> & {
  /** Every note, the measure being played, or only the note asked for. */
  shown: 'all' | 'measure' | 'note'
}

/** The music, with the note to play marked. */
export function DrillMusic({ drill, deck, shown, onLoaded, onLoadFailed }: MusicProps) {
  return (
    <Staff
      score={drillScore(drill, deck, shown)}
      label={`Note ${drill.position + 1} of ${drill.cards.length}`}
      isEdgeToEdge={shown !== 'note'}
      onLoaded={onLoaded}
      onLoadFailed={onLoadFailed}
    />
  )
}

/** The notes asked for so far and to come: all of them, the measure being played, or only the one asked for. */
function drillScore(drill: Drill, deck: readonly Card[], shown: MusicProps['shown']): Score {
  const { cards, position, heard } = drill
  const isRight = isJustRight(drill)
  const notes = cards.map(({ pitch }, index): StaffNote => {
    if (index < position) return { pitch, mark: 'right' }
    if (index > position) return { pitch }
    return {
      pitch,
      mark: isRight ? 'just-right' : 'current',
      playedInstead: isRight ? undefined : heard?.played,
    }
  })
  const measures: StaffNote[][] = []
  for (let first = 0; first < notes.length; first += NOTES_IN_MEASURE) {
    measures.push(notes.slice(first, first + NOTES_IN_MEASURE))
  }
  const measure = measures[Math.floor(position / NOTES_IN_MEASURE)]!
  return {
    staff: 'treble',
    measures: shown === 'all' ? measures : [shown === 'measure' ? measure : [notes[position]!]],
    room: deck.map(({ pitch }) => ({ pitch })),
  }
}

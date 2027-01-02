import { useState } from 'react'
import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { Fretboard } from '../components/Fretboard'
import { PianoPicture } from '../components/Piano'
import { Staff } from '../components/Staff'
import type { Card } from '../engine/cards'
import { isFinished, isJustRight, type Drill } from '../engine/drill'
import { useDrill } from '../hooks/useDrill'
import { PORTRAIT_PHONE, SIDEWAYS_PHONE, useMediaQuery } from '../hooks/useMediaQuery'
import { easiestPlace } from '../music/fretboard'
import { pianoKeys } from '../music/keyboard'
import { parsePitch, pitchName, toMidi } from '../music/pitch'
import { STANDARD_TUNING } from '../music/tuning'
import type { Score, StaffNote } from '../notation/score'
import { DrillResult } from './DrillResult'
import { drillWords } from './drillWords'
import { MicrophoneScreen } from './MicrophoneScreen'

/** Short enough to finish in one sitting. */
const LENGTH = 8
const NOTES_IN_MEASURE = 4
/** Both reach every note of the first lessons, where it is written. An upright phone has room for one octave. */
const KEYS = pianoKeys(toMidi(parsePitch('C4')), 15)
const UPRIGHT_KEYS = pianoKeys(toMidi(parsePitch('C5')), 8)

/** Reading notes off the staff and playing them on the guitar, with no timer. */
export function DrillScreen({ deck, onDone }: { deck: readonly Card[]; onDone: () => void }) {
  const [music, setMusic] = useState<'loading' | 'shown' | 'missing'>('loading')
  const { isListening, problem, drill, hasUnsaved, listen, playAgain, showWhere, hideWhere } = useDrill(
    deck,
    LENGTH,
    music === 'shown',
  )

  if (music === 'missing') return <NoMusic onTryAgain={() => setMusic('loading')} onBack={onDone} />
  if (drill && isFinished(drill)) {
    return (
      <DrillResult
        drill={drill}
        deck={deck}
        hasUnsaved={hasUnsaved}
        onDone={onDone}
        onPlayAgain={playAgain}
      />
    )
  }
  if (!drill || !isListening) {
    return <MicrophoneScreen problem={problem} onTurnOn={listen} onBack={onDone} />
  }
  return (
    <Asking
      drill={drill}
      deck={deck}
      onShowWhere={showWhere}
      onHideWhere={hideWhere}
      onStop={onDone}
      onLoaded={() => setMusic('shown')}
      onLoadFailed={() => setMusic('missing')}
    />
  )
}

type AskingProps = {
  drill: Drill
  deck: readonly Card[]
  onShowWhere: () => void
  onHideWhere: () => void
  onStop: () => void
  onLoaded: () => void
  onLoadFailed: () => void
}

/** One note marked in the music, and what the app heard. CSS class: .drill */
function Asking({ drill, deck, onShowWhere, onHideWhere, onStop, onLoaded, onLoadFailed }: AskingProps) {
  const isUpright = useMediaQuery(PORTRAIT_PHONE)
  const isSideways = useMediaQuery(SIDEWAYS_PHONE)
  const { cards, position, heard, showsWhere } = drill
  const { pitch } = cards[position]!
  const isRight = isJustRight(drill)
  // A phone held sideways has room for the music or the fretboard beside one note of it.
  const showsOneNote = isSideways && showsWhere
  const shown = showsOneNote ? 'note' : isUpright ? 'measure' : 'all'
  const classes = ['screen', 'drill', showsWhere && 'drill--where']
  return (
    <main className={classes.filter(Boolean).join(' ')}>
      <header className="drill__top">
        <Button variant="secondary" onClick={onStop}>
          Stop
        </Button>
        <Progress drill={drill} />
        <p className="drill__count">
          <span className="not-sideways">Note </span>
          {position + 1} of {cards.length}
        </p>
      </header>
      <Staff
        score={drillScore(drill, deck, shown)}
        label={`Note ${position + 1} of ${cards.length}`}
        isEdgeToEdge={!showsOneNote}
        onLoaded={onLoaded}
        onLoadFailed={onLoadFailed}
      />
      <Feedback {...drillWords(drill)} />
      <div className="drill__help">
        {!isRight && (
          <Button variant="secondary" onClick={showsWhere ? onHideWhere : onShowWhere}>
            {!showsWhere ? 'Show me where' : isSideways ? 'Back to the music' : 'Show the piano'}
          </Button>
        )}
      </div>
      {showsWhere ? (
        <Fretboard
          tuning={STANDARD_TUNING}
          place={easiestPlace(pitch, STANDARD_TUNING)!}
          note={pitchName(pitch)}
        />
      ) : (
        !isSideways && (
          <PianoPicture
            keys={isUpright ? UPRIGHT_KEYS : KEYS}
            graded={heard && { midi: toMidi(heard.played), state: isRight ? 'right' : 'wrong' }}
          />
        )
      )}
    </main>
  )
}

/** How far through the drill the learner is, for the eye: the count beside it says the same. */
function Progress({ drill: { cards, position } }: { drill: Drill }) {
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

/** The notes asked for so far and to come: all of them, the measure being played, or only the one asked for. */
function drillScore(drill: Drill, deck: readonly Card[], shown: 'all' | 'measure' | 'note'): Score {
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

/** The music font or the code that draws it didn't arrive. */
function NoMusic({ onTryAgain, onBack }: { onTryAgain: () => void; onBack: () => void }) {
  return (
    <main className="screen">
      <header className="top-bar">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
      </header>
      <div className="message" role="alert">
        <h1 className="message__title">The music didn’t load</h1>
        <p className="message__body">Check your internet, then try again.</p>
        <Button onClick={onTryAgain}>Try again</Button>
      </div>
    </main>
  )
}

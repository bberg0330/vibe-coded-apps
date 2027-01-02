import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import type { Card } from '../engine/cards'
import { isFinished } from '../engine/drill'
import { useDrill } from '../hooks/useDrill'
import { useMicrophone } from '../hooks/useMicrophone'
import { wakeSound } from '../hooks/usePiano'
import type { NoteEvent } from '../input/noteSource'
import type { InstrumentKind } from '../music/instrument'
import { DrillResult } from './DrillResult'
import { GuitarPractice } from './GuitarPractice'
import { MicrophoneScreen } from './MicrophoneScreen'
import { PianoPractice } from './PianoPractice'

/** Short enough to finish in one sitting. */
const LENGTH = 8

/**
 * Reading notes off the staff, with no timer, and playing them on the guitar or
 * the on-screen piano. Only one of them is heard. If the microphone goes away,
 * the drill waits on the same note until it is back, or goes on with the piano.
 */
export function DrillScreen({ deck, onDone }: { deck: readonly Card[]; onDone: () => void }) {
  const [instrument, setInstrument] = useState<InstrumentKind>('guitar')
  const [music, setMusic] = useState<'loading' | 'shown' | 'missing'>('loading')
  const { microphone, problem, turnOn, turnOff } = useMicrophone()
  const { drill, hasUnsaved, begin, hear, showWhere, hideWhere } = useDrill(deck, LENGTH)
  const isOver = drill !== null && isFinished(drill)

  function play(note: NoteEvent) {
    // Nothing counts while there is no music to read.
    if (music === 'shown') hear(instrument, note)
  }
  // Again each time this is drawn, so that it always calls the newest `play`.
  useEffect(() => microphone?.onNote(play))

  useEffect(() => {
    if (isOver) turnOff()
    // Only the moment it ends: playing again turns the microphone on before the next one begins.
  }, [isOver])

  function turnOnMicrophone() {
    if (!drill) begin()
    return turnOn()
  }

  function choosePiano() {
    wakeSound()
    // The browser may still be asking.
    turnOff()
    setInstrument('piano')
    if (!drill) begin()
  }

  async function playAgain() {
    if (instrument === 'guitar') await turnOn()
    begin()
  }

  if (music === 'missing') return <NoMusic onTryAgain={() => setMusic('loading')} onBack={onDone} />
  if (isOver) {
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
  if (!drill || (instrument === 'guitar' && !microphone)) {
    return (
      <MicrophoneScreen
        problem={problem}
        onTurnOn={turnOnMicrophone}
        onUsePiano={choosePiano}
        onBack={onDone}
      />
    )
  }
  const shared = {
    drill,
    deck,
    onShowWhere: showWhere,
    onStop: onDone,
    onLoaded: () => setMusic('shown'),
    onLoadFailed: () => setMusic('missing'),
  }
  return instrument === 'piano' ? (
    <PianoPractice {...shared} onPlay={play} />
  ) : (
    <GuitarPractice {...shared} onHideWhere={hideWhere} />
  )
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

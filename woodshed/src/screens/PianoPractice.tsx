import { useEffect } from 'react'
import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { FeedbackBar } from '../components/FeedbackBar'
import { Piano } from '../components/Piano'
import type { KeyState } from '../components/PianoKey'
import { isJustRight, type Drill } from '../engine/drill'
import { PORTRAIT_PHONE, SIDEWAYS_PHONE, useMediaQuery } from '../hooks/useMediaQuery'
import { usePiano } from '../hooks/usePiano'
import type { NoteEvent } from '../input/noteSource'
import { MIDDLE_C, OCTAVE } from '../music/keyboard'
import { toMidi } from '../music/pitch'
import { DrillMusic, DrillTop, Progress, type PracticeProps } from './DrillParts'
import { drillWords } from './drillWords'

/** Each reaches every note of the first lessons, with keys wide enough for a finger. */
const PIANOS = {
  large: { whiteKeys: 15, start: MIDDLE_C },
  sideways: { whiteKeys: 10, start: MIDDLE_C + OCTAVE },
  upright: { whiteKeys: 8, start: MIDDLE_C + OCTAVE },
}

/**
 * One note marked in the music, to play on the on-screen piano. A phone held
 * sideways has the feedback in the top bar. CSS classes: .drill and
 * .drill--piano
 */
export function PianoPractice({
  drill,
  deck,
  onPlay,
  onShowWhere,
  onStop,
  onLoaded,
  onLoadFailed,
}: PracticeProps & { onPlay: (note: NoteEvent) => void }) {
  const isUpright = useMediaQuery(PORTRAIT_PHONE)
  const isSideways = useMediaQuery(SIDEWAYS_PHONE)
  const { whiteKeys, start } = PIANOS[isUpright ? 'upright' : isSideways ? 'sideways' : 'large']
  const { keys, pressed, sound, computerLetters, onNote, press, lift } = usePiano(whiteKeys, start)
  // Again each time this is drawn, so that it always calls the newest `onPlay`.
  useEffect(() => onNote(onPlay))

  const { state, headline, detail, line } = drillWords(drill, keys)
  const isSilent = sound === 'failed' && state === 'ready' && !drill.showsWhere
  // Its key is marked on the piano already, so there is nothing to go back from.
  const help = !drill.showsWhere && (
    <Button variant="secondary" onClick={onShowWhere}>
      Show me where
    </Button>
  )
  // Kept in place while a right note hides it, so that nothing beside it moves.
  const helpClass = `drill__help${isJustRight(drill) ? ' drill__help--away' : ''}`
  return (
    <main className="screen drill drill--piano">
      {isSideways ? (
        <DrillTop
          drill={drill}
          onStop={onStop}
          message={
            <div className="drill__message" role="status">
              {line === null ? <Progress drill={drill} /> : <FeedbackBar state={state} line={line} />}
            </div>
          }
        >
          {help && <div className={helpClass}>{help}</div>}
        </DrillTop>
      ) : (
        <DrillTop drill={drill} onStop={onStop} />
      )}
      <DrillMusic
        drill={drill}
        deck={deck}
        shown={isUpright ? 'measure' : 'all'}
        onLoaded={onLoaded}
        onLoadFailed={onLoadFailed}
      />
      {!isSideways && (
        <>
          <Feedback
            state={state}
            headline={headline}
            detail={isSilent ? 'The piano sound didn’t load, but your notes still count.' : detail}
          />
          <div className={helpClass}>{help}</div>
        </>
      )}
      <Piano
        keys={keys}
        pressed={pressed}
        marks={marks(drill)}
        computerLetters={computerLetters}
        onPress={press}
        onLift={lift}
      />
    </main>
  )
}

/** The key last played for this note, graded, and the one to play if the learner asked. */
function marks(drill: Drill): Map<number, KeyState> {
  const { cards, position, heard, showsWhere } = drill
  const marked = new Map<number, KeyState>()
  if (showsWhere) marked.set(toMidi(cards[position]!.pitch), 'shown')
  if (heard) marked.set(toMidi(heard.played), isJustRight(drill) ? 'right' : 'wrong')
  return marked
}

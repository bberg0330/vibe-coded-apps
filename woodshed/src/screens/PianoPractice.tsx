import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { FeedbackBar } from '../components/FeedbackBar'
import { Piano } from '../components/Piano'
import type { KeyMark } from '../components/PianoKey'
import type { Card } from '../engine/cards'
import { isJustRight, type Drill } from '../engine/drill'
import { useLayout, WHITE_KEYS } from '../hooks/useLayout'
import { useNotes } from '../hooks/useNotes'
import { usePiano } from '../hooks/usePiano'
import type { NoteEvent } from '../input/noteSource'
import { OCTAVE } from '../music/keyboard'
import { toMidi } from '../music/pitch'
import { DrillMusic, DrillTop, PIANO_START, Progress, type PracticeProps } from './DrillParts'
import { drillWords, pianoLine } from './drillWords'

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
  const layout = useLayout()
  const isSideways = layout === 'sideways'
  const { keys, pressed, sound, computerLetters, source, press, lift } = usePiano(WHITE_KEYS[layout], {
    start: PIANO_START[layout],
    computerStart: lowestC(deck),
  })
  useNotes(source, onPlay)

  const words = drillWords(drill, keys)
  let line = pianoLine(drill, keys)
  if (sound === 'failed' && line === null) {
    words.detail = 'The piano sound didn’t load, but your notes still count.'
    line = 'No sound. Your notes still count.'
  }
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
              <span className="visually-hidden">
                {words.headline}. {words.detail}
              </span>
              {line === null ? <Progress drill={drill} /> : <FeedbackBar state={words.state} line={line} />}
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
        shown={layout === 'upright' ? 'measure' : 'all'}
        onLoaded={onLoaded}
        onLoadFailed={onLoadFailed}
      />
      {!isSideways && (
        <>
          <Feedback {...words} />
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

/** The last C that is no higher than any note in the deck. */
function lowestC(deck: readonly Card[]): number {
  const lowest = Math.min(...deck.map(({ pitch }) => toMidi(pitch)))
  return lowest - (lowest % OCTAVE)
}

/** The key last played for this note, graded, and the one to play if the learner asked. */
function marks(drill: Drill): Map<number, KeyMark> {
  const { cards, position, heard, showsWhere } = drill
  const marked = new Map<number, KeyMark>()
  if (showsWhere) marked.set(toMidi(cards[position]!.pitch), 'shown')
  if (heard) marked.set(toMidi(heard.played), isJustRight(drill) ? 'right' : 'wrong')
  return marked
}

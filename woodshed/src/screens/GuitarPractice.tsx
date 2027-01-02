import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { Fretboard } from '../components/Fretboard'
import { PianoPicture } from '../components/Piano'
import { isJustRight } from '../engine/drill'
import { useLayout, WHITE_KEYS } from '../hooks/useLayout'
import { easiestPlace } from '../music/fretboard'
import { pianoKeys } from '../music/keyboard'
import { pitchName, toMidi } from '../music/pitch'
import { STANDARD_TUNING } from '../music/tuning'
import { DrillMusic, DrillTop, PIANO_START, type PracticeProps } from './DrillParts'
import { drillWords } from './drillWords'

/**
 * One note marked in the music, and what the microphone heard. The piano only
 * shows which note that was. CSS class: .drill
 */
export function GuitarPractice({
  drill,
  deck,
  onShowWhere,
  onHideWhere,
  onStop,
  onLoaded,
  onLoadFailed,
}: PracticeProps & { onHideWhere: () => void }) {
  const layout = useLayout()
  const isSideways = layout === 'sideways'
  const { cards, position, heard, showsWhere } = drill
  const { pitch } = cards[position]!
  const isRight = isJustRight(drill)
  return (
    <main className={`screen drill${showsWhere ? ' drill--where' : ''}`}>
      <DrillTop drill={drill} onStop={onStop} />
      <DrillMusic
        drill={drill}
        deck={deck}
        // A phone held sideways has room for the music or the fretboard beside one note of it.
        shown={isSideways && showsWhere ? 'note' : layout === 'upright' ? 'measure' : 'all'}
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
            keys={pianoKeys(PIANO_START[layout], WHITE_KEYS[layout])}
            graded={heard && { midi: toMidi(heard.played), state: isRight ? 'right' : 'wrong' }}
          />
        )
      )}
    </main>
  )
}

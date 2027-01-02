import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { Fretboard } from '../components/Fretboard'
import { PianoPicture } from '../components/Piano'
import { isJustRight } from '../engine/drill'
import { PORTRAIT_PHONE, SIDEWAYS_PHONE, useMediaQuery } from '../hooks/useMediaQuery'
import { easiestPlace } from '../music/fretboard'
import { pianoKeys } from '../music/keyboard'
import { parsePitch, pitchName, toMidi } from '../music/pitch'
import { STANDARD_TUNING } from '../music/tuning'
import { DrillMusic, DrillTop, type PracticeProps } from './DrillParts'
import { drillWords } from './drillWords'

/** Both reach every note of the first lessons, where it is written. An upright phone has room for one octave. */
const KEYS = pianoKeys(toMidi(parsePitch('C4')), 15)
const UPRIGHT_KEYS = pianoKeys(toMidi(parsePitch('C5')), 8)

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
  const isUpright = useMediaQuery(PORTRAIT_PHONE)
  const isSideways = useMediaQuery(SIDEWAYS_PHONE)
  const { cards, position, heard, showsWhere } = drill
  const { pitch } = cards[position]!
  const isRight = isJustRight(drill)
  const { state, headline, detail } = drillWords(drill)
  return (
    <main className={`screen drill${showsWhere ? ' drill--where' : ''}`}>
      <DrillTop drill={drill} onStop={onStop} />
      <DrillMusic
        drill={drill}
        deck={deck}
        // A phone held sideways has room for the music or the fretboard beside one note of it.
        shown={isSideways && showsWhere ? 'note' : isUpright ? 'measure' : 'all'}
        onLoaded={onLoaded}
        onLoadFailed={onLoadFailed}
      />
      <Feedback state={state} headline={headline} detail={detail} />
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

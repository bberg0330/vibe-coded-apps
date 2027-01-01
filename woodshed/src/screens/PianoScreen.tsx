import type { ReactNode } from 'react'
import { Button } from '../components/Button'
import { SharpSign } from '../components/icons'
import { Piano } from '../components/Piano'
import { Staff } from '../components/Staff'
import { PORTRAIT_PHONE, PRECISE_POINTER, SIDEWAYS_PHONE, useMediaQuery } from '../hooks/useMediaQuery'
import { usePiano } from '../hooks/usePiano'
import { keyName } from '../music/keyboard'
import { fromMidi } from '../music/pitch'
import { aboutKey, allNames, pianoStaff } from './pianoWords'

/** As many white keys as stay wide enough for a finger. */
const WHITE_KEYS = { large: 15, sideways: 10, upright: 8 }

/**
 * A piano to play freely: nothing is asked for or scored. Shows the newest
 * note's name and where it is written. CSS class: .piano-screen
 */
export function PianoScreen({ onBack }: { onBack: () => void }) {
  const layout = useLayout()
  const { keys, pressed, newest, sound, computerLetters, press, lift, lower, higher, tryAgain } = usePiano(
    WHITE_KEYS[layout],
  )

  let soundMessage: ReactNode = null
  if (sound === 'failed') {
    soundMessage = <SoundProblem isShort={layout === 'sideways'} onTryAgain={tryAgain} />
  } else if (sound === 'loading' && newest !== null) {
    // Not before the first key: nothing was missed yet, and loading is often over by then.
    const words =
      layout === 'sideways'
        ? 'Loading sound'
        : 'The piano sound is loading. Keep pressing keys to see their names.'
    soundMessage = <p role="status">{words}</p>
  }

  return (
    <main className="screen piano-screen">
      <div className="piano-screen__back">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
      </div>
      <Staff {...pianoStaff(newest, keys[0]!.midi, WHITE_KEYS[layout], layout === 'large')} isEdgeToEdge />
      <div className="piano-screen__panel">
        {layout === 'sideways' ? (
          <h1 className="piano-screen__short-name">{newest === null ? 'Press any key' : allNames(newest)}</h1>
        ) : (
          // Held upright, a phone has room for only one thing below the name.
          <Played midi={newest} message={layout === 'upright' && soundMessage} />
        )}
        <div className="piano-screen__controls">
          {layout !== 'upright' && soundMessage}
          {layout === 'large' && !soundMessage && computerLetters && (
            <p>Boxed letters are keys on your computer. Z moves lower, X moves higher.</p>
          )}
          <div className="piano-screen__octaves">
            <Button variant="secondary" disabled={!lower} onClick={lower}>
              Lower
            </Button>
            <Button variant="secondary" disabled={!higher} onClick={higher}>
              Higher
            </Button>
          </div>
        </div>
      </div>
      <Piano keys={keys} pressed={pressed} computerLetters={computerLetters} onPress={press} onLift={lift} />
    </main>
  )
}

function useLayout(): keyof typeof WHITE_KEYS {
  const isUpright = useMediaQuery(PORTRAIT_PHONE)
  const isSideways = useMediaQuery(SIDEWAYS_PHONE)
  return isUpright ? 'upright' : isSideways ? 'sideways' : 'large'
}

/** The name of the newest key and what is worth knowing about it, or how to begin. A message takes the place of the rest. */
function Played({ midi, message }: { midi: number | null; message: ReactNode }) {
  const hasComputerKeyboard = useMediaQuery(PRECISE_POINTER)
  if (midi === null) {
    return (
      <div className="piano-screen__played piano-screen__played--nothing">
        <h1>Press any key</h1>
        {message || <p>You’ll see its name here, and how it’s written.</p>}
        {hasComputerKeyboard && <p>Your computer’s keyboard plays too. Start with the letter A.</p>}
      </div>
    )
  }
  const { letter, accidental } = fromMidi(midi)
  const about = aboutKey(midi)
  return (
    <div className="piano-screen__played">
      <h1 className="piano-screen__name" aria-label={keyName(midi)}>
        {letter}
        {accidental !== 0 && <SharpSign />}
      </h1>
      {message || (about && <p>{about}</p>)}
    </div>
  )
}

/** The keys still work, so this stays out of their way. */
function SoundProblem({ isShort, onTryAgain }: { isShort: boolean; onTryAgain: () => void }) {
  return (
    <div className="piano-screen__problem" role="status">
      <p>{isShort ? 'No sound' : 'The piano sound didn’t load.'}</p>
      <Button variant="secondary" onClick={onTryAgain}>
        Try again
      </Button>
    </div>
  )
}

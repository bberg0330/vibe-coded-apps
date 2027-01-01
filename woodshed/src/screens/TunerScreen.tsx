import { Button } from '../components/Button'
import { Feedback } from '../components/Feedback'
import { StringButton } from '../components/StringButton'
import { TunerGauge } from '../components/TunerGauge'
import { useMicrophone } from '../hooks/useMicrophone'
import { useTuner } from '../hooks/useTuner'
import type { Microphone } from '../input/microphone'
import { pitchName } from '../music/pitch'
import { stringOrdinal } from '../music/tuning'
import { MicrophoneScreen } from './MicrophoneScreen'
import { tunerWords } from './tunerWords'

/** Tunes the guitar, once the learner has turned the microphone on. CSS class: .tuner */
export function TunerScreen({ onDone }: { onDone: () => void }) {
  const { microphone, problem, turnOn } = useMicrophone()
  return microphone ? (
    <Tuner microphone={microphone} onDone={onDone} />
  ) : (
    <MicrophoneScreen problem={problem} onTurnOn={turnOn} onBack={onDone} />
  )
}

function Tuner({ microphone, onDone }: { microphone: Microphone; onDone: () => void }) {
  const { tuner, verdict, isPlaying, choose, play } = useTuner(microphone)
  // The string just tuned keeps the gauge until the next one is plucked.
  const shown = tuner.justTuned ?? tuner.current!
  const isInTune = tuner.justTuned !== null
  return (
    <main className="screen tuner">
      <div className="tuner__done">
        <Button variant="secondary" onClick={onDone}>
          Done
        </Button>
      </div>
      <h1 className="tuner__title">
        <span>
          {stringOrdinal(shown)} string, {pitchName(shown.open)}
        </span>
      </h1>
      <div className="tuner__play">
        <Button variant="secondary" onClick={() => play(shown)}>
          Hear <span className="not-portrait">this string</span>
          <span className="portrait-only">it</span>
        </Button>
      </div>
      {/* What is heard then is another string, so the needle would point the wrong way. */}
      <TunerGauge cents={verdict === 'drowned out' ? null : tuner.cents} isInTune={isInTune} />
      <Feedback {...tunerWords(verdict, shown, tuner.current, isPlaying)} />
      <div className="tuner__strings" role="group" aria-label="Strings">
        {tuner.strings.map((string) => (
          <StringButton
            key={string.number}
            string={string}
            state={
              string === tuner.current
                ? 'current'
                : tuner.tuned.includes(string.number)
                  ? 'in-tune'
                  : 'waiting'
            }
            onChoose={() => choose(string)}
          />
        ))}
      </div>
    </main>
  )
}

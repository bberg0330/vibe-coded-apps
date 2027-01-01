import { pitchName } from '../music/pitch'
import { stringOrdinal, type GuitarString } from '../music/tuning'
import { CheckIcon } from './icons'

type Props = {
  string: GuitarString
  state: 'waiting' | 'current' | 'in-tune'
  onChoose: () => void
}

/** One guitar string in the tuner; tap to tune it (Figma "String Button"). CSS class: .string-button */
export function StringButton({ string, state, onChoose }: Props) {
  const note = pitchName(string.open)
  const ordinal = stringOrdinal(string)
  return (
    <button
      type="button"
      className={`string-button string-button--${state}`}
      aria-label={`${note}, ${ordinal} string${state === 'in-tune' ? ', in tune' : ''}`}
      aria-current={state === 'current'}
      onClick={onChoose}
    >
      <span className="string-button__note">{note}</span>
      {state === 'in-tune' ? (
        <CheckIcon className="string-button__check" />
      ) : (
        <span className="string-button__number">{ordinal}</span>
      )}
    </button>
  )
}

import type { Verdict } from '../engine/tuner'
import type { StringSound } from '../hooks/useTuner'
import { pitchName } from '../music/pitch'
import { stringOrdinal, type GuitarString } from '../music/tuning'

type Words = { state: 'listening' | 'right'; headline: string; detail: string }

/** What the tuner says about the string on the gauge, and what to do next. `next` is the string to pluck now. */
export function tunerWords(
  verdict: Verdict,
  shown: GuitarString,
  next: GuitarString | null,
  sound: StringSound,
): Words {
  const note = pitchName(shown.open)
  const ordinal = stringOrdinal(shown)
  const untilMiddle = `the ${ordinal} string slowly until the line reaches the middle.`
  // Tightening the wrong string could snap it.
  const isItThisOne = `Is it the ${ordinal} string you’re plucking? If so,`

  const listening = (headline: string, detail: string): Words => ({ state: 'listening', headline, detail })
  const right = (headline: string, detail: string): Words => ({ state: 'right', headline, detail })

  if (sound === 'playing')
    return listening(`This is ${note}`, `Listen, then match the ${ordinal} string to it.`)
  if (sound === 'failed')
    return listening(
      'The sound didn’t load',
      'Check your internet, then try again. You can still tune without it.',
    )
  switch (verdict) {
    case 'waiting':
      return listening(`Pluck the ${ordinal} string`, `${whichString(shown)}Let it ring.`)
    case 'drowned out':
      return listening(
        'Other strings are ringing',
        `Lay your hand on them to stop them, then pluck the ${ordinal} string.`,
      )
    case 'far too low':
      return listening('Much too low', `${isItThisOne} tighten it slowly.`)
    case 'too low':
      return listening('Too low', `Tighten ${untilMiddle}`)
    case 'a little low':
      return listening('A little low', `Tighten ${untilMiddle}`)
    case 'holding':
      return listening('Right there', 'Let it ring.')
    case 'stopped too soon':
      return listening('Nearly there', `Pluck the ${ordinal} string again and let it ring.`)
    case 'a little high':
      return listening('A little high', `Loosen ${untilMiddle}`)
    case 'too high':
      return listening('Too high', `Loosen ${untilMiddle}`)
    case 'far too high':
      return listening('Much too high', `${isItThisOne} loosen it slowly.`)
    case 'in tune':
      return right(`That’s ${note}`, `Next, pluck the ${stringOrdinal(next!)} string.`)
    case 'finished':
      return right('All six are in tune', 'You’re ready to play.')
  }
}

function whichString({ number }: GuitarString): string {
  if (number === 6) return 'It’s the thickest one. '
  return number === 1 ? 'It’s the thinnest one. ' : ''
}

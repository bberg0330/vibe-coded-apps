// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=38-28
// component=PianoKey
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/PianoKey.tsx

import figma from 'figma'

const instance = figma.selectedInstance
const state = instance.getEnum('State', { Rest: 'rest', Pressed: 'pressed', Right: 'right', Wrong: 'wrong' })
const computerLetter = instance.getBoolean('Show computer key')
  ? ` computerLetter="${instance.getString('Computer key')}"`
  : ''

// A key that shows a grade is only there to look at.
const onTap = state === 'rest' || state === 'pressed' ? ' onTap={() => tap(place.midi)}' : ''

// Kind, Note, Show note and Show middle all follow from `place`, one of `pianoKeys(start, whiteKeys)`.
export default {
  id: 'PianoKey',
  imports: ["import { PianoKey } from '../components/PianoKey'"],
  example: figma.code`<PianoKey place={place} state="${state}"${computerLetter}${onTap} />`,
  metadata: { nestable: true },
}

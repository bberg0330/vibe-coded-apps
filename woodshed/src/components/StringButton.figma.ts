// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=3-33
// component=StringButton
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/StringButton.tsx

import figma from 'figma'

const instance = figma.selectedInstance
const state = instance.getEnum('State', { Waiting: 'waiting', Current: 'current', 'In tune': 'in-tune' })

// The note and the string's number both come from `string`, one of STANDARD_TUNING.
export default {
  id: 'StringButton',
  imports: ["import { StringButton } from '../components/StringButton'"],
  example: figma.code`<StringButton string={string} state="${state}" onChoose={() => choose(string)} />`,
  metadata: { nestable: true },
}

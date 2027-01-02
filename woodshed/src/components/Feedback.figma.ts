// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=3-52
// component=Feedback
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/Feedback.tsx

import figma from 'figma'

const instance = figma.selectedInstance

// Size has no prop: the CSS makes it Compact on every phone.
export default {
  id: 'Feedback',
  imports: ["import { Feedback } from '../components/Feedback'"],
  example: figma.code`<Feedback
  state="${instance.getEnum('State', { Listening: 'listening', Ready: 'ready', Right: 'right', Wrong: 'wrong' })}"
  headline="${instance.getString('Headline')}"
  detail="${instance.getString('Detail')}"
/>`,
  metadata: { nestable: true },
}

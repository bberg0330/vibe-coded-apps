// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=27-278
// component=FeedbackBar
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/FeedbackBar.tsx

import figma from 'figma'

const instance = figma.selectedInstance
const state = instance.getEnum('State', {
  Listening: 'listening',
  Ready: 'ready',
  Right: 'right',
  Wrong: 'wrong',
})

export default {
  id: 'FeedbackBar',
  imports: ["import { FeedbackBar } from '../components/FeedbackBar'"],
  example: figma.code`<FeedbackBar state="${state}" line="${instance.getString('Headline')}" />`,
  metadata: { nestable: true },
}

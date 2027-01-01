// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=3-8
// component=Button
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/Button.tsx

import figma from 'figma'

const instance = figma.selectedInstance

// Size has no prop: the CSS makes every button Compact on a phone held sideways.
// Nor has `disabled` one in Figma, where screens draw it as 40% opacity.
export default {
  id: 'Button',
  imports: ["import { Button } from '../components/Button'"],
  example: figma.code`<Button variant="${instance.getEnum('Kind', { Primary: 'primary', Secondary: 'secondary' })}" onClick={onClick}>${instance.getString('Label')}</Button>`,
  metadata: { nestable: true },
}

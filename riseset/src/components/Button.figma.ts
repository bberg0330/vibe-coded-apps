// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-6
// component=Button
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/Button.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'Button',
  imports: ["import { Button } from './Button'"],
  example: figma.code`<Button variant="${instance.getEnum('Type', { Primary: 'primary', Secondary: 'secondary' })}">${instance.getString('Label')}</Button>`,
  metadata: { nestable: true },
}

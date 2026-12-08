// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-38
// component=RoutineStep
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/RoutineStep.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'RoutineStep',
  imports: ["import { RoutineStep } from './RoutineStep'"],
  example: figma.code`<RoutineStep stepType="${instance.getString('Step type')}" product="${instance.getString('Product')}" done={${instance.getEnum('State', { 'To do': 'false', Done: 'true' })}}${instance.getBoolean('Show check') ? ' onToggle={toggle}' : ''}${instance.getBoolean('Show why') ? ' onWhy={openWhy}' : ''} />`,
  metadata: { nestable: true },
}

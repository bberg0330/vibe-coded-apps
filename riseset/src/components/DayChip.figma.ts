// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-23
// component=DayChip
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/DayChip.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'DayChip',
  imports: ["import { DayChip } from './DayChip'"],
  example: figma.code`<DayChip day="Tue" date={14} active={${instance.getEnum('State', { Active: 'true', Recovery: 'false', 'Today active': 'true', 'Today recovery': 'false' })}} today={${instance.getEnum('State', { Active: 'false', Recovery: 'false', 'Today active': 'true', 'Today recovery': 'true' })}} />`,
  metadata: { nestable: true },
}

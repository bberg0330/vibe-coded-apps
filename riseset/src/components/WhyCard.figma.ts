// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-39
// component=WhyCard
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/WhyCard.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'WhyCard',
  imports: ["import { WhyCard } from './WhyCard'"],
  example: figma.code`<WhyCard title="Why tonight" body="${instance.getString('Body')}" />`,
  metadata: { nestable: true },
}

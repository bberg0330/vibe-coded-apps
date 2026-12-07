// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-48
// component=QuizOption
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/QuizOption.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'QuizOption',
  imports: ["import { QuizOption } from './QuizOption'"],
  example: figma.code`<QuizOption label="${instance.getString('Label')}" selected={${instance.getEnum('State', { Default: 'false', Selected: 'true' })}} onSelect={onSelect} />`,
  metadata: { nestable: true },
}

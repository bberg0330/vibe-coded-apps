// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=456-801
// component=PickOption
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/PickOption.tsx

import figma from 'figma'

const selected = figma.selectedInstance.getEnum('State', {
  Default: false,
  Selected: true,
})
// The avatar initial is derived from the name in code, so only Name maps.
const name = figma.selectedInstance.getString('Name')

export default {
  id: 'PickOption',
  imports: ["import { PickOption } from './PickOption'"],
  example: figma.code`<PickOption
  name="${name}"
  selected={${selected}}
  onSelect={onSelect}
/>`,
  metadata: { nestable: true },
}

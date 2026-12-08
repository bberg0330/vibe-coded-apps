// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=2-135
// component=TabBar
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/TabBar.tsx

import figma from 'figma'

const instance = figma.selectedInstance

// Code builds the Tabs=Three bar (Today, Week, Shelf); Learn comes later, so it maps to Today for now.
export default {
  id: 'TabBar',
  imports: ["import { TabBar } from './TabBar'"],
  example: figma.code`<TabBar active="${instance.getEnum('Active', { Today: 'today', Week: 'week', Shelf: 'shelf', Learn: 'today' })}" onChange={setTab} />`,
  metadata: { nestable: true },
}

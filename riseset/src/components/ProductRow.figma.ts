// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=10-36
// component=ProductRow
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/ProductRow.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'ProductRow',
  imports: ["import { ProductRow } from './ProductRow'"],
  example: figma.code`<ProductRow name="${instance.getString('Product')}" brand="${instance.getString('Brand')}" schedule="${instance.getString('Schedule')}" tone="${instance.getEnum('Use', { Morning: 'morning', Night: 'night', Both: 'night', 'Add-on': 'addon' })}" onSelect={onSelect} />`,
  metadata: { nestable: true },
}

// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=493-896
// component=ServiceConnectRow
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/ServiceConnectRow.tsx

import figma from 'figma'

const name = figma.selectedInstance.getString('Name')
const state = figma.selectedInstance.getEnum('State', {
  Disconnected: 'disconnected',
  Connected: 'connected',
  Expired: 'expired',
})

export default {
  id: 'ServiceConnectRow',
  imports: ["import { ServiceConnectRow } from './ServiceConnectRow'"],
  example: figma.code`<ServiceConnectRow
  name="${name}"
  state="${state}"
  caption={caption}
  onAction={onAction}
  busy={busy}
/>`,
  metadata: { nestable: true },
}

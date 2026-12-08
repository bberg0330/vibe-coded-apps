// url=https://www.figma.com/design/r7gFeqlE88lsoNVUmoorF0/Skincare-Routine-App-Design?node-id=112-777
// component=NightRow
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/riseset/src/components/NightRow.tsx

import figma from 'figma'

const instance = figma.selectedInstance

export default {
  id: 'NightRow',
  imports: ["import { NightRow } from './NightRow'"],
  example: figma.code`<NightRow title="${instance.getString('Title')}" products="${instance.getString('Products')}" kind="${instance.getEnum('Type', { Active: 'active', Recovery: 'recovery' })}" when="${instance.getEnum('When', { Upcoming: 'upcoming', Tonight: 'tonight', Past: 'past' })}"${instance.getBoolean('Used') ? ' used' : ''} onOpen={openNight} />`,
  metadata: { nestable: true },
}

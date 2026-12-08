// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=373-1976
// component=HistoryMenu
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/HistoryMenu.tsx

import figma from 'figma'

// The Figma component has no props: it always shows every row. In code,
// "Change whose pick" (only movie nights with a recorded pick) and "Move to
// Seen before" are left out when nothing handles them, and the delete
// row reads "Deleting…" (disabled) while a delete is in flight.
export default {
  id: 'HistoryMenu',
  imports: ["import { HistoryMenu } from './HistoryMenu'"],
  example: figma.code`<HistoryMenu
  onChangePick={onChangePick}
  onMoveToSeenBefore={onMoveToSeenBefore}
  onDelete={onDelete}
/>`,
  metadata: { nestable: true },
}

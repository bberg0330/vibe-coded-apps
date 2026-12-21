// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=522-9248
// component=OfflineBanner
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/OfflineBanner.tsx

import figma from 'figma'

// No props or variants: one fixed message, shown while the app works from saved data.
export default {
  id: 'OfflineBanner',
  imports: ["import { OfflineBanner } from './OfflineBanner'"],
  example: figma.code`<OfflineBanner />`,
  metadata: { nestable: true },
}

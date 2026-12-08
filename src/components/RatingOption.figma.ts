// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=456-789
// component=RatingOption
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/RatingOption.tsx

import figma from 'figma'

const selected = figma.selectedInstance.getEnum('State', {
  Default: false,
  Selected: true,
})
// Kind=Glyph shows the emoji above the label; Kind=Text ("Didn't watch") has no glyph.
const hasGlyph = figma.selectedInstance.getEnum('Kind', {
  Glyph: true,
  Text: false,
})
const glyph = figma.selectedInstance.getString('Glyph')
const label = figma.selectedInstance.getString('Label')
const glyphProp = hasGlyph ? `\n  glyph="${glyph}"` : ''

export default {
  id: 'RatingOption',
  imports: ["import { RatingOption } from './RatingOption'"],
  example: figma.code`<RatingOption${glyphProp}
  label="${label}"
  selected={${selected}}
  onSelect={onSelect}
/>`,
  metadata: { nestable: true },
}

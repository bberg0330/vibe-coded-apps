// url=https://www.figma.com/design/AyqatTUabGSfuEqwxhRQB1/Woodshed-App-Design?node-id=38-362
// component=Piano
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/woodshed/src/components/Piano.tsx

import figma from 'figma'

// The keys drawn in Figma are examples. How many there are depends on the layout; the CSS sets their sizes.
// A drill also passes `marks`, which has no property here, and gives `usePiano` a place to stay.
const whiteKeys = figma.selectedInstance.getEnum('Layout', {
  'iPad and Mac': 15,
  'Phone sideways': 10,
  'Phone upright': 8,
})

export default {
  id: 'Piano',
  imports: ["import { Piano } from '../components/Piano'", "import { usePiano } from '../hooks/usePiano'"],
  example: figma.code`const { keys, pressed, computerLetters, press, lift } = usePiano(${whiteKeys})

<Piano keys={keys} pressed={pressed} computerLetters={computerLetters} onPress={press} onLift={lift} />`,
}

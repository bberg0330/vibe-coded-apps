import {
  Accidental,
  BarlineType,
  Clef,
  Font,
  Formatter,
  Stave,
  StaveNote,
  SVGContext,
  VexFlow,
  Voice,
  VoiceMode,
} from 'vexflow/core'
import { pitchId, type Pitch } from '../music/pitch'
import type { Layout } from './layout'
import type { Score } from './score'

/** VexFlow's staff space. Music is drawn at this size, then scaled. */
const SPACE = 10
const LINE_WIDTH = 1.1
const BARLINE_WIDTH = 1.2

const INK = inkOf('var(--paper-ink)')
const RIGHT = inkOf('var(--paper-right)')

/** VexFlow measures the music font as it draws, so this has to finish first. Its own loader would use a public CDN. */
export function loadMusicFont(): Promise<void> {
  fontLoaded ??= Font.load('Bravura', '/fonts/bravura.woff2').then(
    () => VexFlow.setFonts('Bravura'),
    (error) => {
      // The next staff tries again.
      fontLoaded = undefined
      throw error
    },
  )
  return fontLoaded
}
let fontLoaded: Promise<void> | undefined

/** Draws the lines, clef, notes and barlines into `target`, in place of what was there. */
export function engrave(target: SVGGElement, score: Score, layout: Layout): void {
  const scale = layout.space / SPACE
  const place = (px: number) => px / scale

  target.replaceChildren()
  target.setAttribute('transform', `translate(0 ${layout.top}) scale(${scale})`)
  const context = new SVGContext(target as unknown as HTMLElement)
  // High notes and clefs reach above the top line, which is at 0.
  context.svg.setAttribute('overflow', 'visible')
  context.setDefaultStyle(INK)
  context.setFillStyle(INK.fillStyle).setStrokeStyle(INK.strokeStyle)

  const stave = new Stave(place(layout.lineStart), 0, place(layout.lineEnd - layout.lineStart), {
    spaceAboveStaffLn: 0,
  })
  stave.setBegBarType(BarlineType.NONE).setEndBarType(BarlineType.NONE)
  stave.setContext(context)
  context.setLineWidth(LINE_WIDTH)
  stave.drawWithStyle()

  for (const x of layout.barlines) {
    context.fillRect(place(x) - BARLINE_WIDTH / 2, -LINE_WIDTH / 2, BARLINE_WIDTH, 4 * SPACE + LINE_WIDTH)
  }

  const clef = new Clef(score.clef).setStave(stave)
  clef.setX(place(layout.clefLeft)).setContext(context).drawWithStyle()

  const notes = layout.notes.map(({ note }) => {
    const drawn = new StaveNote({
      keys: [keyOf(note.pitch)],
      duration: 'q',
      clef: score.clef,
      autoStem: true,
    })
    if (note.pitch.accidental) drawn.addModifier(new Accidental(note.pitch.accidental === 1 ? '#' : 'b'))
    const ink = note.mark === 'right' ? RIGHT : INK
    drawn.setStyle(ink).setLedgerLineStyle({ ...ink, lineWidth: LINE_WIDTH })
    return drawn.setStave(stave)
  })
  const voice = new Voice().setMode(VoiceMode.SOFT).addTickables(notes)
  new Formatter().joinVoices([voice]).format([voice])
  notes.forEach((note, index) => {
    const column = note.getTickContext()
    const middle = note.getAbsoluteX() + note.getGlyphWidth() / 2
    column.setX(column.getX() + place(layout.notes[index]!.x) - middle)
    note.setContext(context).drawWithStyle()
  })
}

/** VexFlow's name for a pitch: `f#/5`. */
function keyOf(pitch: Pitch): string {
  return pitchId(pitch)
    .toLowerCase()
    .replace(/(-?\d+)$/, '/$1')
}

function inkOf(color: string) {
  return { fillStyle: color, strokeStyle: color }
}

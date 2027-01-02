import {
  Accidental,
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
import type { Pitch } from '../music/pitch'
import type { Layout, StaffPlace } from './layout'

/** VexFlow's staff space. Music is drawn at this size, then scaled. */
const SPACE = 10
const LINE_WIDTH = 1.1
const BARLINE_WIDTH = 1.2
/** The font's brace in staff spaces: as tall as one staff, so a grand staff's is stretched. */
const BRACE = { character: '\ue000', height: 3.988, width: 0.328 }
/** A music font's size is the height of a staff. */
const FONT_SIZE = 4 * SPACE

const INK = styleFor('var(--paper-ink)')
const RIGHT = styleFor('var(--paper-right)')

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

/** Draws the lines, clefs, brace, notes and barlines into `target`, in place of what was there. */
export function engrave(target: SVGGElement, layout: Layout): void {
  const scale = layout.space / SPACE
  const place = (px: number) => px / scale

  target.replaceChildren()
  target.setAttribute('transform', `translate(0 ${layout.top}) scale(${scale})`)
  const context = new SVGContext(target as unknown as HTMLElement)
  // High notes and clefs reach above the top line, which is at 0.
  context.svg.setAttribute('overflow', 'visible')
  context.setDefaultStyle(INK)
  context.setFillStyle(INK.fillStyle).setStrokeStyle(INK.strokeStyle)

  // VexFlow would draw the lines half a unit below where it puts the notes, so they are drawn here.
  const topOf = (staff: StaffPlace) => place(staff.top - layout.top)
  for (const staff of layout.staffs) {
    for (let line = 0; line < 5; line++) {
      const y = topOf(staff) + line * SPACE - LINE_WIDTH / 2
      context.fillRect(place(layout.lineStart), y, place(layout.lineEnd - layout.lineStart), LINE_WIDTH)
    }
  }
  const bottomLine = topOf(layout.staffs.at(-1)!) + 4 * SPACE
  for (const x of layout.barlines) {
    context.fillRect(place(x) - BARLINE_WIDTH / 2, -LINE_WIDTH / 2, BARLINE_WIDTH, bottomLine + LINE_WIDTH)
  }
  if (layout.brace) {
    context.svg.append(drawBrace(place(layout.brace.left), place(layout.brace.width), bottomLine))
  }

  const staves = new Map(
    layout.staffs.map((staff) => {
      const options = { spaceAboveStaffLn: 0 }
      const stave = new Stave(0, topOf(staff), place(layout.lineEnd), options).setContext(context)
      const clef = new Clef(staff.clef).setStave(stave)
      clef.setX(place(layout.clefLeft)).setContext(context).drawWithStyle()
      return [staff.clef, stave]
    }),
  )

  // The formatter can't space a staff with nothing on it.
  if (!layout.notes.length) return

  const notes = layout.notes.map(({ note, clef, sign }) => {
    const drawn = new StaveNote({
      keys: [keyOf(note.pitch)],
      duration: 'q',
      clef,
      autoStem: true,
    })
    if (sign) drawn.addModifier(new Accidental(sign))
    const ink = note.mark === 'right' || note.mark === 'just-right' ? RIGHT : INK
    drawn.setStyle(ink).setLedgerLineStyle({ ...ink, lineWidth: LINE_WIDTH })
    return drawn.setStave(staves.get(clef)!)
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

/** VexFlow's own brace is a plain curve, so this stretches the music font's from the top line to `bottom`. */
function drawBrace(left: number, width: number, bottom: number): SVGTextElement {
  const brace = document.createElementNS('http://www.w3.org/2000/svg', 'text')
  const scaleX = width / (BRACE.width * SPACE)
  const scaleY = bottom / (BRACE.height * SPACE)
  brace.setAttribute('transform', `translate(${left} ${bottom}) scale(${scaleX} ${scaleY})`)
  brace.setAttribute('font-family', 'Bravura')
  brace.setAttribute('font-size', `${FONT_SIZE}px`)
  brace.setAttribute('font-weight', 'normal')
  brace.setAttribute('fill', INK.fillStyle)
  brace.setAttribute('stroke', 'none')
  brace.textContent = BRACE.character
  return brace
}

/** VexFlow's name for a place on the staff: `f/5`. Signs are added to the note separately. */
function keyOf({ letter, octave }: Pitch): string {
  return `${letter.toLowerCase()}/${octave}`
}

function styleFor(color: string) {
  return { fillStyle: color, strokeStyle: color }
}

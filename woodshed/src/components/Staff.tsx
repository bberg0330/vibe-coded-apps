import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { layOut, type Frame, type Layout } from '../notation/layout'
import type { Score } from '../notation/score'

type Engraver = typeof import('../notation/engrave')

type Props = {
  score: Score
  /** What a screen reader says in place of the music. In a drill, don't give away the answers. */
  label: string
  /** On a phone held sideways, runs the lines to both edges of the paper. */
  isEdgeToEdge?: boolean
}

/**
 * Sheet music on its paper, with a check, pointer or ✕ on the notes that have
 * one. Give it a height; the music shrinks if it doesn't fit. CSS class:
 * .staff, which sets how large the music is.
 */
export function Staff({ score, label, isEdgeToEdge = false }: Props) {
  const paper = useRef<HTMLDivElement>(null)
  const music = useRef<SVGGElement>(null)
  const engraver = useEngraver()
  const [frame, setFrame] = useState<Frame | null>(null)
  const layout = useMemo(() => frame && layOut(score, frame), [score, frame])

  useLayoutEffect(() => {
    const measure = () => setFrame(frameOf(paper.current!))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(paper.current!)
    return () => observer.disconnect()
  }, [isEdgeToEdge])

  useLayoutEffect(() => {
    if (engraver && layout) engraver.engrave(music.current!, score, layout)
  }, [engraver, score, layout])

  return (
    <div className={`staff${isEdgeToEdge ? ' staff--edge-to-edge' : ''}`} ref={paper}>
      <svg className="staff__music" role="img" aria-label={label}>
        {engraver && layout && <Columns layout={layout} />}
        <g ref={music} />
        {engraver && layout && <Marks layout={layout} />}
      </svg>
    </div>
  )
}

/** The highlight behind the current note. */
function Columns({ layout: { notes, column } }: { layout: Layout }) {
  return notes.map(
    ({ note, x }, index) =>
      note.mark === 'current' && (
        <rect
          key={index}
          className="staff__column"
          x={x - column.width / 2}
          y={column.top}
          width={column.width}
          height={column.height}
        />
      ),
  )
}

/** Everything that goes over the music. The shapes are drawn in staff spaces, around their middle. */
function Marks({ layout: { notes, space, markRow, labelMiddle } }: { layout: Layout }) {
  const at = (x: number, y: number) => `translate(${x} ${y}) scale(${space})`
  return notes.map(({ note, x, wrong }, index) => (
    <g key={index}>
      {note.mark === 'right' && (
        <path className="staff__check" transform={at(x, markRow)} d="M-0.4 0.02L-0.12 0.32L0.4 -0.32" />
      )}
      {note.mark === 'current' && (
        <path className="staff__pointer" transform={at(x, markRow)} d="M-0.42 -0.3H0.42L0 0.3Z" />
      )}
      {wrong && (
        <path
          className="staff__cross"
          transform={at(wrong.x, wrong.y)}
          d="M-0.28 -0.28L0.28 0.28M0.28 -0.28L-0.28 0.28"
        />
      )}
      {note.label && (
        <text className="staff__label" x={x} y={labelMiddle}>
          {note.label}
        </text>
      )}
    </g>
  ))
}

/** Loads VexFlow and its font the first time a staff is shown, so the rest of the app doesn't wait for them. */
function useEngraver(): Engraver | null {
  const [engraver, setEngraver] = useState<Engraver | null>(null)
  useEffect(() => {
    let isGone = false
    import('../notation/engrave').then(async (loaded) => {
      await loaded.loadMusicFont()
      if (!isGone) setEngraver(loaded)
    })
    return () => {
      isGone = true
    }
  }, [])
  return engraver
}

/** The paper's size on screen, and what its CSS asks for. Null while the paper is hidden. */
function frameOf(paper: HTMLElement): Frame | null {
  if (!paper.clientWidth || !paper.clientHeight) return null
  const style = getComputedStyle(paper)
  return {
    widthPx: paper.clientWidth,
    heightPx: paper.clientHeight,
    spacePx: parseFloat(style.getPropertyValue('--staff-space')),
    labelPx: parseFloat(style.lineHeight),
    paddingPx: parseFloat(style.paddingLeft),
    isEdgeToEdge: style.getPropertyValue('--staff-ends').trim() === 'open',
  }
}

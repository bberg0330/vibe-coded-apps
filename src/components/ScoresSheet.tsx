import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { SectionHeading } from './SectionHeading'
import { ScoreBreakdown } from './ScoreBreakdown'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { useRtScores } from '../hooks/useFilmScores'
import type { Movie } from '../types'

/** What the sheet needs to know about the film it's for. */
export type ScoresFilm = Pick<Movie, 'tmdbId' | 'title' | 'year'>

/**
 * The Scores sheet: the label and every public score for one film (ScoreBreakdown), opened from the
 * scores on any card. Done, the scrim or Escape closes it; focus is held inside
 * while open (useDialogFocus). A film with no Rotten Tomatoes score has no sheet.
 * Figma: Proposal: Rotten Tomatoes scores, section B ScoresSheet (504:161).
 */
export function ScoresSheet({ film, onClose }: { film: ScoresFilm; onClose: () => void }) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  const rt = useRtScores(film.tmdbId)
  const heading = film.year !== null ? `${film.title} · ${film.year}` : film.title
  return (
    <>
      <button className="scrim" aria-label="Close scores" tabIndex={-1} onClick={onClose} />
      <div className="sheet scores-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={`Scores for ${film.title}`}>
        <div className="topbar">
          <SectionHeading>{heading}</SectionHeading>
          <button className="link" onClick={onClose}>Done</button>
        </div>
        {rt && <ScoreBreakdown tmdbId={film.tmdbId} rt={rt} />}
        <p className="scores-note">From each site’s public page, refreshed nightly. Scales are the sites’ own, not converted.</p>
      </div>
    </>
  )
}

const OpenScores = createContext<((film: ScoresFilm) => void) | null>(null)

/**
 * Hosts the one Scores sheet at the app's root, so a sheet opened from a card
 * never renders inside the card (whose clicks open the film) or under a
 * scrolling rail. Cards reach it with useOpenScores.
 */
export function ScoresSheetHost({ children }: { children: ReactNode }) {
  const [film, setFilm] = useState<ScoresFilm | null>(null)
  const close = useCallback(() => setFilm(null), [])
  return (
    <OpenScores.Provider value={setFilm}>
      {children}
      {film && <ScoresSheet film={film} onClose={close} />}
    </OpenScores.Provider>
  )
}

/** Opens the Scores sheet for a film; null outside a ScoresSheetHost, where scores aren't tappable. */
export function useOpenScores(): ((film: ScoresFilm) => void) | null {
  return useContext(OpenScores)
}

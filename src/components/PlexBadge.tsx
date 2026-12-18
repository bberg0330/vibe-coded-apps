import type { PlexFilm } from '../types'

/**
 * "Plex ↗": opens the film in a Plex library shared with the household. A
 * link, so it gets a gold outline the plain service badges don't have, and
 * "may be unavailable" after it when the server hasn't answered lately.
 * Figma: Badge (Plex) in WatchlistRow, MovieCard and RecommendationCard.
 */
export function PlexBadge({ title, plex }: { title: string; plex: PlexFilm }) {
  return (
    <>
      <a className="badge badge-link" href={plex.url} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${title} on Plex`}>
        Plex <span aria-hidden="true">↗</span>
      </a>
      {plex.stale && <span className="badges-empty">may be unavailable</span>}
    </>
  )
}

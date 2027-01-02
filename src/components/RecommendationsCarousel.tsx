import { RecommendationCard } from './RecommendationCard'
import { usePlexIds } from '../hooks/usePlexFilms'
import { SectionHeading } from './SectionHeading'
import { castReason } from '../data/recommendationRanking'
import type { Movie } from '../types'
import type { RecommendationWithAttribution } from '../data/recommendations'

type Props = {
  /** `reason` is the caption from `whyThisOne`; without it the card falls back to the shared-cast line. */
  movies: (RecommendationWithAttribution & { reason?: string | null })[]
  title: string
  onOpen?: (movie: Movie) => void
  onToggleWatchlist?: (movie: Movie) => void
  isOnWatchlist?: (tmdbId: number) => boolean
  isWatchlistPending?: (tmdbId: number) => boolean
}

/**
 * Horizontal-scrolling row of recommended films. Uses `RecommendationCard`
 * rather than `MovieCard`: the row form needs horizontal room this rail does
 * not have, and squeezing it truncated nearly every title.
 */
export function RecommendationsCarousel({
  movies, title, onOpen, onToggleWatchlist, isOnWatchlist, isWatchlistPending,
}: Props) {
  const plex = usePlexIds(movies.map((m) => m.tmdbId))
  if (movies.length === 0) return null

  return (
    <section className="recommendations" aria-label={title}>
      <SectionHeading>{title}</SectionHeading>
      <div className="recommendations-row">
        {movies.map((movie) => {
          return (
            <div className="recommendation-item" key={movie.tmdbId}>
              <RecommendationCard
                movie={movie}
                onOpen={onOpen}
                reason={movie.reason !== undefined ? movie.reason : castReason(movie.viaActors)}
                onToggleWatchlist={onToggleWatchlist}
                onWatchlist={isOnWatchlist?.(movie.tmdbId) ?? false}
                watchlistPending={isWatchlistPending?.(movie.tmdbId) ?? false}
                plex={plex.get(movie.tmdbId)}
              />
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Kept for the Figma snippet and tests: the shared-cast caption. */
export const reasonFor = castReason

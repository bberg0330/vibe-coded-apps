import { useEffect, useState } from 'react'
import { getMovieCredits, getMovieDetails, getWatchProviders } from '../api/tmdb'
import { getRottenTomatoesScores } from '../api/omdb'
import { MovieCard } from '../components/MovieCard'
import { PersonCard } from '../components/PersonCard'
import { ErrorRetry } from '../components/ErrorRetry'
import { SectionHeading } from '../components/SectionHeading'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { castRouteKey } from '../router'
import type { CastMember, Movie } from '../types'
import { SkeletonRows } from '../components/SkeletonRows'

const INITIAL_CAST = 15

type Props = {
  movie: Movie
  onOpenActor: (actor: CastMember) => void
  onToggleWatched: (movie: Movie) => void
  watchedCount: number
  pending?: boolean
  watchingLabel?: string | null
  onToggleWatchlist?: (movie: Movie) => void
  onWatchlist?: boolean
  watchlistPending?: boolean
}

export function CastScreen({
  movie, onOpenActor, onToggleWatched, watchedCount, pending,
  watchingLabel, onToggleWatchlist, onWatchlist, watchlistPending,
}: Props) {
  const [cast, setCast] = useState<CastMember[]>([])
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading')
  const [expanded, setExpanded] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [displayMovie, setDisplayMovie] = useState(movie)

  useScrollRestoration(castRouteKey(movie.tmdbId), status !== 'loading')

  useEffect(() => {
    let cancelled = false
    setDisplayMovie(movie)
    getRottenTomatoesScores(movie.tmdbId).then((scores) => {
      if (cancelled) return
      setDisplayMovie((m) => ({
        ...m,
        tomatometer: scores.critic ?? m.tomatometer,
        popcornmeter: scores.audience ?? m.popcornmeter,
      }))
    })
    // The synopsis: a film opened from the watchlist, History or Rewind arrives
    // without one, so the screen looks it up itself.
    if (!movie.overview) {
      getMovieDetails(movie.tmdbId).then((details) => {
        if (!cancelled && details.overview) setDisplayMovie((m) => ({ ...m, overview: details.overview }))
      }).catch(() => {
        // No synopsis is a fine fallback.
      })
    }
    // Where it can be watched: a film opened from a recommendation or search
    // arrives without this, so the screen looks it up itself.
    getWatchProviders(movie.tmdbId).then((availability) => {
      if (cancelled) return
      const found = availability.streaming.length > 0 || availability.rent.length > 0
      if (found) setDisplayMovie((m) => ({ ...m, availability }))
    }).catch(() => {
      // Keep whatever the opener passed in; no badge is a fine fallback.
    })
    return () => { cancelled = true }
  }, [movie.tmdbId])

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    // Reset here, not in a second effect: a movie change reuses this component
    // instance (React keeps state across a cast->cast navigation), so the
    // previous film's cast/expansion would otherwise leak into the new one.
    setCast([])
    setExpanded(false)

    getMovieCredits(movie.tmdbId)
      .then((members) => {
        if (cancelled) return
        setCast(members)
        setStatus('done')
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })

    return () => { cancelled = true }
  }, [movie.tmdbId, attempt])

  const visible = expanded ? cast : cast.slice(0, INITIAL_CAST)

  return (
    <div className="screen">
      <MovieCard
        movie={displayMovie}
        watched={watchedCount > 0}
        pending={pending}
        noOpen
        onToggleWatched={onToggleWatched}
        watchingLabel={watchingLabel}
        onToggleWatchlist={onToggleWatchlist}
        onWatchlist={onWatchlist}
        watchlistPending={watchlistPending}
      />

      {displayMovie.overview && (
        <>
          <SectionHeading>Synopsis</SectionHeading>
          <p className="synopsis">{displayMovie.overview}</p>
        </>
      )}

      <SectionHeading>Cast</SectionHeading>
      {status === 'loading' && <SkeletonRows label="Loading cast…" />}
      {status === 'error' && (
        <ErrorRetry message="Couldn't load the cast." onRetry={() => setAttempt((a) => a + 1)} />
      )}
      {status === 'done' && cast.length === 0 && (
        <p className="empty">No cast listed for this film.</p>
      )}

      {status === 'done' && visible.map((person) => (
        <PersonCard key={person.tmdbId} person={person} onOpen={onOpenActor} />
      ))}

      {status === 'done' && !expanded && cast.length > INITIAL_CAST && (
        <button className="link" onClick={() => setExpanded(true)}>
          Show all {cast.length}
        </button>
      )}
    </div>
  )
}

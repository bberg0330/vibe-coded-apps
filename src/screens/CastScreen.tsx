import { useEffect, useState } from 'react'
import { getMovieCredits, getMovieDetails, getWatchProviders } from '../api/tmdb'
import { getRottenTomatoesScores } from '../api/omdb'
import { MovieCard } from '../components/MovieCard'
import { PersonCard } from '../components/PersonCard'
import { ScoresCard } from '../components/ScoresCard'
import { ErrorRetry } from '../components/ErrorRetry'
import { SectionHeading } from '../components/SectionHeading'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { usePlexIds } from '../hooks/usePlexFilms'
import { castRouteKey } from '../router'
import { shareFilm } from '../data/shareFilm'
import { Button } from '../components/Button'
import type { CastMember, Movie } from '../types'
import { SkeletonRows } from '../components/SkeletonRows'
import { RatingPicker } from '../components/RatingPicker'
import { nightLabel, othersLine, pickLabel, ratingOf } from '../data/ratings'
import type { Profile } from '../data/profiles'
import type { Rating, WatchEntry } from '../types'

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
  /**
   * The film's latest movie night, for the "Your rating" card (Figma 03
   * Screens · 16, frame 7). Omitted, or with no watch, the card is hidden.
   */
  yourRating?: {
    watch: WatchEntry | null
    me: string
    profiles: Profile[]
    onRate: (rating: Rating | null) => void
    pending?: boolean
  }
}

export function CastScreen({
  movie, onOpenActor, onToggleWatched, watchedCount, pending,
  watchingLabel, onToggleWatchlist, onWatchlist, watchlistPending, yourRating,
}: Props) {
  const [cast, setCast] = useState<CastMember[]>([])
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading')
  const [expanded, setExpanded] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [displayMovie, setDisplayMovie] = useState(movie)
  // Which film's where-to-watch lookup has answered, so an empty answer can say so.
  const [checkedId, setCheckedId] = useState<number | null>(null)
  // What the Share button last did, shown on it for a moment: 'copied' or 'failed'.
  const [shareNote, setShareNote] = useState<'copied' | 'failed' | null>(null)
  useEffect(() => {
    if (shareNote === null) return undefined
    const timer = setTimeout(() => setShareNote(null), 2000)
    return () => clearTimeout(timer)
  }, [shareNote])
  // A different film is a different link.
  useEffect(() => setShareNote(null), [movie.tmdbId])
  const share = async () => {
    const result = await shareFilm(displayMovie)
    setShareNote(result === 'copied' ? 'copied' : result === 'failed' ? 'failed' : null)
  }

  useScrollRestoration(castRouteKey(movie.tmdbId), status !== 'loading')
  const plex = usePlexIds([movie.tmdbId])

  useEffect(() => {
    let cancelled = false
    setDisplayMovie(movie)
    getRottenTomatoesScores(movie.tmdbId).then((scores) => {
      if (cancelled) return
      setDisplayMovie((m) => ({
        ...m,
        // A looked-up null critic score beats the stored one.
        tomatometer: scores.critic !== undefined ? scores.critic : m.tomatometer,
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
      setCheckedId(movie.tmdbId)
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
        availabilityChecked={checkedId === movie.tmdbId}
        onToggleWatched={onToggleWatched}
        watchingLabel={watchingLabel}
        onToggleWatchlist={onToggleWatchlist}
        onWatchlist={onWatchlist}
        watchlistPending={watchlistPending}
        plex={plex.get(movie.tmdbId)}
        hideScores
      />

      <div className="film-share">
        <Button variant="secondary" onClick={() => { void share() }}>
          {shareNote === 'copied' ? '✓ Link copied' : shareNote === 'failed' ? 'Couldn’t copy the link' : <><span aria-hidden="true">🔗 </span>Share this film</>}
        </Button>
        <span className="sr-only" role="status">{shareNote === 'copied' ? 'Link copied' : shareNote === 'failed' ? 'Couldn’t copy the link' : ''}</span>
      </div>

      {/* Every score, directly under the header (which shows none); hidden with no Rotten Tomatoes score. */}
      <ScoresCard tmdbId={movie.tmdbId} />

      {yourRating?.watch && (() => {
        const { watch, me, profiles } = yourRating
        const pick = pickLabel(watch, me, profiles)
        const others = othersLine(watch, me, profiles)
        return (
          <section className="your-rating" aria-label="Your rating">
            <p className="your-rating-label">{['Your rating', watch.watchedAt ? nightLabel(watch.watchedAt) : 'Seen before', pick].filter(Boolean).join(' · ')}</p>
            <RatingPicker
              fill
              allowNotWatched
              label={`Your rating of ${watch.movie.title}`}
              value={ratingOf(watch, me)}
              disabled={yourRating.pending}
              onChange={yourRating.onRate}
            />
            {others && <span className="your-rating-others">{others}</span>}
          </section>
        )
      })()}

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

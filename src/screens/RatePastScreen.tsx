import { useState } from 'react'
import { posterUrl } from '../api/tmdb'
import { Button } from '../components/Button'
import { RatingPicker } from '../components/RatingPicker'
import { nightLabel, othersLine, pickLabel, ratingOf } from '../data/ratings'
import type { Profile } from '../data/profiles'
import type { Rating, WatchEntry } from '../types'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { RATE_PAST_ROUTE_KEY } from '../router'

/**
 * "Rate past films": one film at a time, 👎 👍 ❤️ or Skip. A rating saves and
 * moves on; Skip marks the film as never asked again; ← Previous goes back one
 * to change an answer. Close (the top bar's Back) skips nothing.
 * Figma: 03 Screens · 17 (frames 3–5). .rate-past
 */
export function RatePastScreen({
  films, me, profiles, onRate, onSkip, onDone, isPending,
}: {
  /** The films to ask about: the list is frozen when the screen opens, each entry read fresh by the caller. */
  films: WatchEntry[]
  me: string
  profiles: Profile[]
  onRate: (watch: WatchEntry, rating: Rating | null) => void
  onSkip: (watch: WatchEntry) => void
  /** Leaves the screen (Done on the end state). */
  onDone: () => void
  isPending: (watch: WatchEntry) => boolean
}) {
  useScrollRestoration(RATE_PAST_ROUTE_KEY, true)
  const [index, setIndex] = useState(0)
  const [rated, setRated] = useState<Set<string>>(new Set())
  const total = films.length
  const keyOf = (w: WatchEntry) => `${w.movie.tmdbId}:${w.watchedAt}`

  if (index >= total) {
    return (
      <div className="screen rate-past rate-past-done">
        <span className="rate-past-done-glyph" aria-hidden="true">🎬</span>
        <h1>All caught up</h1>
        <p className="rate-past-meta">
          {total === 0 ? 'Nothing left to rate' : `You rated ${rated.size} ${rated.size === 1 ? 'film' : 'films'}`}
        </p>
        <Button className="rate-past-done-button" onClick={onDone}>Done</Button>
      </div>
    )
  }

  const film = films[index]
  const mine = ratingOf(film, me)
  const pick = pickLabel(film, me, profiles)
  const others = othersLine(film, me, profiles)
  const meta = [
    film.movie.year,
    film.watchedAt === null ? 'Seen before' : `Last watched ${nightLabel(film.watchedAt)}`,
    pick,
  ].filter(Boolean).join(' · ')

  const choose = (r: Rating | null) => {
    onRate(film, r)
    setRated((prev) => {
      const next = new Set(prev)
      if (r === null) next.delete(keyOf(film))
      else next.add(keyOf(film))
      return next
    })
    if (r !== null) setIndex(index + 1)
  }

  return (
    <div className="screen rate-past">
      <div className="rate-past-head">
        <span className="rate-past-label">Rate past films</span>
        <span className="rate-past-count">{index + 1} of {total}</span>
      </div>
      <div className="rate-past-progress" role="progressbar" aria-label="Films rated" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1}>
        <span style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
      <div className="rate-past-film">
        {film.movie.posterPath
          ? <img className="rate-past-poster" src={posterUrl(film.movie.posterPath, 'w342') ?? undefined} alt="" />
          : <div className="rate-past-poster poster-empty" aria-hidden="true" />}
        <h1 className="rate-past-title">{film.movie.title}</h1>
        <p className="rate-past-meta">{meta}</p>
        {others && <p className="rate-past-meta">{others}</p>}
      </div>
      <RatingPicker
        fill
        allowNotWatched
        label={`Your rating of ${film.movie.title}`}
        value={mine}
        disabled={isPending(film)}
        onChange={choose}
      />
      <div className="rate-past-nav">
        <button className="link tap-target" disabled={index === 0} onClick={() => setIndex(index - 1)}>← Previous</button>
        <button className="link tap-target" onClick={() => { if (mine === undefined) onSkip(film); setIndex(index + 1) }}>Skip</button>
      </div>
    </div>
  )
}

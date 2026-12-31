import { useEffect, useMemo, useState } from 'react'
import { posterUrl } from '../api/tmdb'
import { Poster } from '../components/Poster'
import type { Profile } from '../data/profiles'
import { cachedGenres, rememberGenres } from '../data/genreCache'
import { hours, monthName, plural, recapYears, shortDate, yearNights, yearRecap } from '../data/yourYear'
import { yearTaste } from '../data/yearTaste'
import type { WatchEntry } from '../types'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { yourYearRouteKey } from '../router'

/**
 * Your year: the household's own movie nights for one year (dated nights only,
 * local time). ‹ › step between years that have nights. Totals, Who chose best,
 * Your taste (top genres and the best-liked one; appears once genres are known for
 * most of the year's films, so it pops in after a lookup), Longest streak, Top-rated film (hidden when nothing was rated), Busiest month.
 * Figma: 03 Screens · 20 (frames 2 and 3). .your-year
 */
export function YourYearScreen({ year, history, profiles, onChangeYear, onOpenFilm }: {
  year: number
  history: WatchEntry[]
  profiles: Profile[]
  onChangeYear: (year: number) => void
  onOpenFilm?: (movie: WatchEntry['movie']) => void
}) {
  useScrollRestoration(yourYearRouteKey(year), true)
  const years = recapYears(history) // newest first
  const index = years.indexOf(year)
  const older = index >= 0 ? years[index + 1] : years.find((y) => y < year)
  const newer = index > 0 ? years[index - 1] : index < 0 ? [...years].reverse().find((y) => y > year) : undefined
  const recap = yearRecap(history, year, profiles)
  const yearFilms = useMemo(() => yearNights(history, year), [history, year])
  const [, genresArrived] = useState(0)
  useEffect(() => {
    let live = true
    void rememberGenres(yearFilms.map((e) => e.movie.tmdbId)).then(() => { if (live) genresArrived((n) => n + 1) })
    return () => { live = false }
  }, [yearFilms])
  const taste = yearTaste(yearFilms, cachedGenres)
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? id

  return (
    <div className="screen your-year">
      <div className="year-switcher">
        <YearStep label="Previous year" glyph="‹" target={older} onGo={onChangeYear} />
        <h1>Your {year}</h1>
        <YearStep label="Next year" glyph="›" target={newer} onGo={onChangeYear} />
      </div>

      {recap.films === 0 ? (
        <p className="empty">No movie nights on the {year} bill.</p>
      ) : (
        <>
          <section className="stat-card" aria-label="Totals">
            <div className="stat-totals">
              <Total n={recap.films} unit="film" />
              <Total n={hours(recap.minutes)} unit="hour" />
            </div>
            {recap.timedFilms < recap.films && <p className="stat-note">Hours from {recap.timedFilms} of {plural(recap.films, 'film')}</p>}
          </section>

          <section className="stat-card" aria-labelledby="chose-best">
            <h2 className="stat-label" id="chose-best">Who chose best</h2>
            {recap.pickers.map((p) => (
              <div className="stat-row" key={p.profileId}>
                <div>
                  <p className="stat-title">{nameOf(p.profileId)}</p>
                  <p className="stat-sub">
                    {p.share === null ? 'Not enough picks yet' : `${p.liked} of ${plural(p.rated, 'night')} liked`}
                  </p>
                </div>
                {p.share !== null && <p className="stat-score">{Math.round(p.share * 100)}%</p>}
              </div>
            ))}
          </section>

          {taste && (
            <section className="stat-card" aria-labelledby="taste">
              <h2 className="stat-label" id="taste">Your taste</h2>
              {taste.top.map((g) => (
                <div key={g.genre}>
                  <p className="stat-title">{g.genre}</p>
                  <p className="stat-sub">{plural(g.films, 'film')}</p>
                </div>
              ))}
              {taste.loved && (
                <div>
                  <p className="stat-title">Loved most: {taste.loved.genre}</p>
                  <p className="stat-sub">{taste.loved.liked} of {taste.loved.rated} liked</p>
                </div>
              )}
            </section>
          )}

          {recap.streak && (
            <section className="stat-card" aria-labelledby="streak">
              <h2 className="stat-label" id="streak">Longest streak</h2>
              <div className="stat-pair">
                <p className="stat-title">{plural(recap.streak.weeks, 'week')}</p>
                <p className="stat-sub">{shortDate(recap.streak.from)} – {shortDate(recap.streak.to)}</p>
              </div>
            </section>
          )}

          {recap.topFilms.length > 0 && (
            <section className="stat-card" aria-labelledby="top-film">
              <h2 className="stat-label" id="top-film">Top-rated film{recap.topFilms.length > 1 ? 's (tie)' : ''}</h2>
              {recap.topFilms.map(({ entry, likedBy }) => (
                <button type="button" className="stat-film" key={`${entry.movie.tmdbId}-${entry.watchedAt}`} onClick={() => onOpenFilm?.(entry.movie)}>
                  <Poster src={posterUrl(entry.movie.posterPath)} />
                  <span className="stat-pair">
                    <span className="stat-title">{entry.movie.title}</span>
                    <span className="stat-sub">
                      <span aria-hidden="true">👍 </span>from {likedBy.length === profiles.length && profiles.length > 1 ? 'both' : likedBy.map(nameOf).join(' and ')} · {shortDate(entry.watchedAt)}
                    </span>
                  </span>
                </button>
              ))}
            </section>
          )}

          {recap.busiestMonth && (
            <section className="stat-card" aria-labelledby="busiest">
              <h2 className="stat-label" id="busiest">Busiest month</h2>
              <p className="stat-title">{monthName(recap.busiestMonth.month)} · {plural(recap.busiestMonth.nights, 'night')}</p>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function YearStep({ label, glyph, target, onGo }: { label: string; glyph: string; target?: number; onGo: (y: number) => void }) {
  return (
    <button
      type="button"
      className="year-step"
      aria-label={target === undefined ? label : `${label}, ${target}`}
      aria-disabled={target === undefined}
      onClick={() => { if (target !== undefined) onGo(target) }}
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  )
}

function Total({ n, unit }: { n: number; unit: string }) {
  return <div><p className="stat-big">{n}</p><p className="stat-sub">{n === 1 ? unit : `${unit}s`}</p></div>
}

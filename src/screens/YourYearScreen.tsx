import { posterUrl } from '../api/tmdb'
import { Poster } from '../components/Poster'
import type { Profile } from '../data/profiles'
import { hours, monthName, plural, recapYears, shortDate, yearRecap } from '../data/yourYear'
import type { WatchEntry } from '../types'

/**
 * Your year: the household's own movie nights for one year (dated nights only,
 * local time). ‹ › step between years that have nights. Totals, Who chose best,
 * Longest streak, Top-rated film (hidden when nothing was rated), Busiest month.
 * Figma: 03 Screens · 20 (frames 2 and 3). .your-year
 */
export function YourYearScreen({ year, history, profiles, onChangeYear, onOpenFilm }: {
  year: number
  history: WatchEntry[]
  profiles: Profile[]
  onChangeYear: (year: number) => void
  onOpenFilm?: (movie: WatchEntry['movie']) => void
}) {
  const years = recapYears(history) // newest first
  const i = years.indexOf(year)
  const older = i >= 0 ? years[i + 1] : years.find((y) => y < year)
  const newer = i > 0 ? years[i - 1] : i < 0 ? [...years].reverse().find((y) => y > year) : undefined
  const r = yearRecap(history, year, profiles)
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? id

  return (
    <div className="screen your-year">
      <div className="year-switcher">
        <YearStep label="Previous year" glyph="‹" target={older} onGo={onChangeYear} />
        <h1>Your {year}</h1>
        <YearStep label="Next year" glyph="›" target={newer} onGo={onChangeYear} />
      </div>

      {r.films === 0 ? (
        <p className="empty">No movie nights logged in {year}.</p>
      ) : (
        <>
          <section className="stat-card" aria-label="Totals">
            <div className="stat-totals">
              <div><p className="stat-big">{r.films}</p><p className="stat-sub">{r.films === 1 ? 'film' : 'films'}</p></div>
              <div><p className="stat-big">{hours(r.minutes)}</p><p className="stat-sub">{hours(r.minutes) === 1 ? 'hour' : 'hours'}</p></div>
            </div>
            {r.timedFilms < r.films && <p className="stat-note">Hours from {r.timedFilms} of {plural(r.films, 'film')}</p>}
          </section>

          <section className="stat-card" aria-labelledby="chose-best">
            <h2 className="stat-label" id="chose-best">Who chose best</h2>
            {r.pickers.map((p) => (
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

          {r.streak && (
            <section className="stat-card" aria-labelledby="streak">
              <h2 className="stat-label" id="streak">Longest streak</h2>
              <div className="stat-pair">
                <p className="stat-title">{plural(r.streak.weeks, 'week')}</p>
                <p className="stat-sub">{shortDate(r.streak.from)} – {shortDate(r.streak.to)}</p>
              </div>
            </section>
          )}

          {r.topFilms.length > 0 && (
            <section className="stat-card" aria-labelledby="top-film">
              <h2 className="stat-label" id="top-film">Top-rated film{r.topFilms.length > 1 ? 's (tie)' : ''}</h2>
              {r.topFilms.map(({ entry, likedBy }) => (
                <button type="button" className="stat-film" key={`${entry.movie.tmdbId}-${entry.watchedAt}`} onClick={() => onOpenFilm?.(entry.movie)}>
                  <Poster src={posterUrl(entry.movie.posterPath)} />
                  <span className="stat-pair">
                    <span className="stat-title">{entry.movie.title}</span>
                    <span className="stat-sub">
                      👍 from {likedBy.length === profiles.length && profiles.length > 1 ? 'both' : likedBy.map(nameOf).join(' and ')} · {shortDate(entry.watchedAt)}
                    </span>
                  </span>
                </button>
              ))}
            </section>
          )}

          {r.busiestMonth && (
            <section className="stat-card" aria-labelledby="busiest">
              <h2 className="stat-label" id="busiest">Busiest month</h2>
              <p className="stat-title">{monthName(r.busiestMonth.month)} · {plural(r.busiestMonth.nights, 'night')}</p>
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

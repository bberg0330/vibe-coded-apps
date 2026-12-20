import { useEffect, useState } from 'react'
import { getRewindYears, type RewindYearSummary } from '../api/rewind'
import { rewindProgress } from '../data/rewindProgress'
import { ErrorRetry } from '../components/ErrorRetry'
import { SkeletonRows } from '../components/SkeletonRows'
import { YearTile } from '../components/YearTile'
import { YourYearCard } from '../components/YourYearCard'
import { recapYears, yearSummary } from '../data/yourYear'
import type { WatchEntry } from '../types'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { REWIND_ROUTE_KEY } from '../router'

/** Rewind home: a grid of every year that's ready, newest first, with household progress. */
export function RewindScreen({ onOpenYear, history = [], onOpenYourYear }: {
  onOpenYear: (year: number) => void
  /** Household history, for the Your year card (hidden with no dated nights). */
  history?: WatchEntry[]
  onOpenYourYear?: (year: number) => void
}) {
  const [years, setYears] = useState<RewindYearSummary[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useScrollRestoration(REWIND_ROUTE_KEY, years !== null || error)

  useEffect(() => {
    let live = true
    setError(false)
    getRewindYears().then((y) => { if (live) setYears(y) }, () => { if (live) setError(true) })
    return () => { live = false }
  }, [attempt])

  const latest = recapYears(history)[0]
  const summary = latest === undefined ? null : yearSummary(history, latest)

  return (
    <div className="screen">
      <h1 className="rewind-title">Rewind</h1>
      {summary && latest !== undefined && onOpenYourYear && (
        <YourYearCard year={latest} films={summary.films} minutes={summary.minutes} onOpen={() => onOpenYourYear(latest)} />
      )}
      <p className="empty rewind-sub">The best of each year you missed in theaters.</p>
      {error && <ErrorRetry message="Couldn't load Rewind." onRetry={() => setAttempt((a) => a + 1)} />}
      {!error && years === null && <SkeletonRows label="Loading years" count={2} />}
      {years && years.length === 0 && <p className="empty">No years are ready yet. The first unlocks once its scores arrive.</p>}
      {years && years.length > 0 && (
        <>
          <div className="year-grid">
            {years.map(({ year, ids, formerIds }) => (
              <YearTile
                key={year}
                year={year}
                watched={rewindProgress(ids, formerIds)}
                total={ids.length}
                onOpen={() => onOpenYear(year)}
              />
            ))}
          </div>
          <p className="empty rewind-sub">A new year unlocks most nights as scores arrive.</p>
        </>
      )}
    </div>
  )
}
